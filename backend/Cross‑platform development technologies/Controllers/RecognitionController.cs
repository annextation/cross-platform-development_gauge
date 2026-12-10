using Cross_platform_development_technologies.Contracts;
using Cross_platform_development_technologies.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Cross_platform_development_technologies.Controllers
{
    [ApiController]
    [Route("api/recognition")]
    [Authorize(Roles = "Admin")]
    public class RecognitionController : ControllerBase
    {
        private readonly GaugeService _gauges;
        private readonly RecognitionService _recognition;

        public RecognitionController(GaugeService gauges, RecognitionService recognition)
        {
            _gauges = gauges;
            _recognition = recognition;
        }

        [HttpPost]
        [RequestSizeLimit(11 * 1024 * 1024)]
        public async Task<ActionResult<RecognitionResponse>> Recognize([FromForm] IFormFile photo, [FromForm] int gaugeId, CancellationToken cancellationToken)
        {
            var gauge = await _gauges.GetByIdAsync(gaugeId);
            if (gauge is null) return NotFound(new { message = "Манометр не найден." });
            try { return Ok(await _recognition.RecognizeAsync(photo, gauge, cancellationToken)); }
            catch (ArgumentException exception) { return BadRequest(new { message = exception.Message }); }
            catch (OperationCanceledException) { return StatusCode(504, new { message = "Обработка заняла слишком много времени. Попробуйте уменьшить изображение." }); }
            catch (InvalidOperationException exception) { return StatusCode(503, new { message = exception.Message }); }
        }
    }
}
