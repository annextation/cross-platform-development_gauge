using System.Diagnostics;
using System.Globalization;
using System.Text.Json;
using Cross_platform_development_technologies.Contracts;
using Cross_platform_development_technologies.Models;

namespace Cross_platform_development_technologies.Services
{
    public class RecognitionService
    {
        private readonly IConfiguration _configuration;
        private readonly IWebHostEnvironment _environment;
        private static readonly SemaphoreSlim Gate = new(1, 1);

        public RecognitionService(IConfiguration configuration, IWebHostEnvironment environment)
        {
            _configuration = configuration;
            _environment = environment;
        }

        public async Task<RecognitionResponse> RecognizeAsync(IFormFile photo, Gauge gauge, CancellationToken cancellationToken)
        {
            if (photo.Length == 0 || photo.Length > 10 * 1024 * 1024)
                throw new ArgumentException("Размер фотографии должен быть от 1 байта до 10 МБ.");
            var extension = Path.GetExtension(photo.FileName).ToLowerInvariant();
            if (extension != ".png" && extension != ".jpg" && extension != ".jpeg")
                throw new ArgumentException("Выберите фотографию PNG или JPEG.");

            var python = Path.GetFullPath(_configuration["Recognition:PythonPath"] ?? "../../.venv/Scripts/python.exe", _environment.ContentRootPath);
            var script = Path.GetFullPath(_configuration["Recognition:ScriptPath"] ?? "../../python-module/web_recognize.py", _environment.ContentRootPath);
            if (!File.Exists(python) || !File.Exists(script))
                throw new InvalidOperationException("Модуль распознавания не настроен на сервере.");

            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
            timeout.CancelAfter(TimeSpan.FromSeconds(150));
            await Gate.WaitAsync(timeout.Token);
            var temporary = Path.Combine(Path.GetTempPath(), Guid.NewGuid().ToString("N") + extension);
            try
            {
                await using (var stream = File.Create(temporary))
                    await photo.CopyToAsync(stream, timeout.Token);

                var start = new ProcessStartInfo(python)
                {
                    RedirectStandardOutput = true,
                    RedirectStandardError = true,
                    UseShellExecute = false,
                    CreateNoWindow = true,
                    WorkingDirectory = Path.GetDirectoryName(script)!
                };
                start.Environment["PYTHONIOENCODING"] = "utf-8";
                start.ArgumentList.Add(script);
                start.ArgumentList.Add(temporary);
                start.ArgumentList.Add(gauge.ScaleMin.ToString(CultureInfo.InvariantCulture));
                start.ArgumentList.Add(gauge.ScaleMax.ToString(CultureInfo.InvariantCulture));
                using var process = Process.Start(start) ?? throw new InvalidOperationException("Не удалось запустить Python.");
                var output = process.StandardOutput.ReadToEndAsync(timeout.Token);
                var errors = process.StandardError.ReadToEndAsync(timeout.Token);
                try { await process.WaitForExitAsync(timeout.Token); }
                catch { if (!process.HasExited) process.Kill(true); throw; }
                var text = await output;
                await errors;
                if (process.ExitCode != 0)
                    throw new ArgumentException("Не удалось распознать изображение. Проверьте формат фотографии и доступность модели Python.");
                return JsonSerializer.Deserialize<RecognitionResponse>(text, new JsonSerializerOptions { PropertyNameCaseInsensitive = true })
                    ?? throw new InvalidOperationException("Модуль распознавания вернул пустой ответ.");
            }
            finally
            {
                try { if (File.Exists(temporary)) File.Delete(temporary); }
                finally { Gate.Release(); }
            }
        }
    }
}
