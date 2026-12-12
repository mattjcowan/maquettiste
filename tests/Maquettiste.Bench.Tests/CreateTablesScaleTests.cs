using Maquettiste.Bench.Synthetic;

namespace Maquettiste.Bench.Tests;

/// <summary>
/// Building the synthetic model runs "Create tables…" in memory for every database (SyntheticModel.Tables.cs). It stays roughly linear in the
/// model: a binding field once looked its relation end up by scanning every end of every relation, once per foreign key column.
/// </summary>
public sealed class CreateTablesScaleTests
{
    [Fact]
    [Trait("Category", "Timing")] // wall-clock ratio: not in the per-push run (ci.yml excludes it), advisory in bench.yml
    public void Create_tables_on_a_few_thousand_entities_stays_roughly_linear()
    {
        // GitHub's own machines (RUNNER_ENVIRONMENT=github-hosted, as gate3.sh reads it) time this badly: from 2026-11-28 to 2026-12-12 its
        // macOS runners measured 4.5 to 8.6 and a Linux one 5.1, while the same code measured 3.4 to 3.8 elsewhere, even on 3 busy cores, and
        // grew almost linearly from 500 to 6,000 entities. There it runs on Linux only, with twice the bound; elsewhere the bound stays.
        var hosted = Environment.GetEnvironmentVariable("RUNNER_ENVIRONMENT") == "github-hosted";
        if (hosted && OperatingSystem.IsMacOS())
            Assert.Skip("Timings on GitHub's macOS machines are too noisy for this check; it runs on their Linux machines and on any other machine.");
        var bound = hosted ? 8.4 : 4.2;

        _ = SyntheticModel.Build(Options(200)); // compiles the code paths, so the timings below compare work, not first runs

        // The sizes alternate, so a stretch of a busy machine slows both, and each keeps its fastest run. Garbage collection pauses are left
        // out: they grow with the heap the test holds, not with the work Create tables does, and on a small runner they made linear work
        // look 4x. Without them, linear work gives about 3 at these sizes (3.0 measured); the scan of every end gave 5.3 to 6.2 and grows with
        // the model. The bound sits between them with room on both sides.
        var small = TimeSpan.MaxValue;
        var large = TimeSpan.MaxValue;
        for (var run = 0; run < 2; run++)
        {
            small = Min(small, Time(Options(1_000)));
            large = Min(large, Time(Options(3_000)));
        }

        Assert.True(large.TotalMilliseconds < bound * Math.Max(small.TotalMilliseconds, 50),
            $"Create tables took {small.TotalMilliseconds:F0} ms on 1,000 entities and {large.TotalMilliseconds:F0} ms on 3,000 (garbage collection pauses left out; the bound is {bound}x)");
    }

    private static SyntheticModelOptions Options(int entities) =>
        new() { Seed = 42, Entities = entities, Relations = entities * 4, Fanout = 1, IncludeExamplePacks = false };

    private static TimeSpan Min(TimeSpan a, TimeSpan b) => a < b ? a : b;

    /// <summary>One build's Create tables time without the garbage collection pauses within it.</summary>
    private static TimeSpan Time(SyntheticModelOptions options)
    {
        var model = SyntheticModel.Build(options);
        return model.CreateTablesTime - model.CreateTablesGcPause;
    }
}
