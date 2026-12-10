namespace Cross_platform_development_technologies.Contracts
{
    public class RecognitionResponse
    {
        public List<RecognitionReading> Readings { get; set; } = new();
        public List<string> Warnings { get; set; } = new();
        public int Width { get; set; }
        public int Height { get; set; }
    }

    public class RecognitionReading
    {
        public double Pressure { get; set; }
        public double Confidence { get; set; }
        public double[] Box { get; set; } = Array.Empty<double>();
        public Dictionary<string, double[]> Points { get; set; } = new();
    }
}
