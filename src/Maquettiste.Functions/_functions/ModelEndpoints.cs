using Maquettiste.Engine;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace Maquettiste.Functions;

/// <summary>The model: the index, elements with <c>If-Match</c>, atomic batches and references (phase2-design.md section 3.7).</summary>
public static class ModelEndpoints
{
    /// <summary>
    /// Summaries of every element, with the index's hash as ETag and <c>Cache-Control: no-cache</c> (E5e): a request whose
    /// <c>If-None-Match</c> names the current tag gets 304 with no body. The index filters narrow it, and <paramref name="limit"/> or
    /// <paramref name="cursor"/> page it by (kind, name, id): the body is then one page and a <c>Link</c> header with <c>rel="next"</c>
    /// names the next one. A filtered or paged answer carries no ETag (<c>Cache-Control: no-store</c>).
    /// </summary>
    /// <param name="locale">A declared locale: <c>displayName</c> comes from its fallback chain (reference-types-seeds-localization.md
    /// section 3.8), and the ETag covers the locale and its shards.</param>
    /// <param name="kind">Only this kind.</param>
    /// <param name="package">Only elements directly in this package (id or name).</param>
    /// <param name="tag">Only elements with this tag.</param>
    /// <param name="category">Only elements in this category.</param>
    /// <param name="stereotype">Only elements with this stereotype.</param>
    /// <param name="query">Only elements whose name contains this text, ignoring case.</param>
    /// <param name="cursor">The cursor of the page (from the previous page's <c>Link</c>).</param>
    /// <param name="limit">The page size, 1 to 1000 (100 when only a cursor is given).</param>
    /// <param name="context">The request.</param>
    /// <param name="store">The model store.</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>200 with the summaries, 304, or 400 for an undeclared locale, a bad cursor or limit.</returns>
    /// <param name="snapshots">The snapshots: <c>?snapshot=&lt;id&gt;</c> reads one, read-only, instead of the working model.</param>
    [HttpGet("/api/model/index")]
    public static Task<IResult> Index(string? locale, string? kind, string? package, string? tag, string? category, string? stereotype, string? query,
        string? cursor, string? limit, HttpContext context, ModelStore store, SnapshotLibrary snapshots, CancellationToken ct) => Api.GuardAsync(context, async () =>
    {
        var asOf = await SnapshotEndpoints.AsOfAsync(context, snapshots, ct).ConfigureAwait(false);
        if (asOf.Problem is { } missing)
            return missing;
        store = asOf.Store ?? store;
        ArgumentNullException.ThrowIfNull(context);
        ArgumentNullException.ThrowIfNull(store);
        if (!ModelPages.TryParseLimit(limit, out var size, out var limitError))
            return Api.BadRequest(limitError!);
        var snapshot = await store.GetSnapshotAsync(ct).ConfigureAwait(false);
        var index = snapshot.Summaries();
        string etag;
        if (!string.IsNullOrEmpty(locale) && locale != snapshot.Localization.Settings?.DefaultLocale)
        {
            if (!snapshot.Localization.IsTranslated(locale))
                return Api.BadRequest($"'{locale}' is not a declared locale.");
            etag = ModelReads.LocalizedIndexTag(snapshot, index, locale);
            index = ModelReads.Localize(snapshot, index, locale);
        }
        else
        {
            etag = ModelReads.IndexTag(index);
        }

        var filter = new ElementFilter(kind, package, tag, category, stereotype, query);
        var paged = !string.IsNullOrEmpty(limit) || !string.IsNullOrEmpty(cursor);
        if (filter.IsEmpty && !paged)
        {
            Api.SetETag(context, etag);
            context.Response.Headers.CacheControl = "no-cache";
            if (Api.TryReadTag(context.Request.Headers.IfNoneMatch.ToString(), out var seen) && seen == etag)
                return Results.StatusCode(StatusCodes.Status304NotModified);
            return Api.Json(index);
        }

        context.Response.Headers.CacheControl = "no-store";
        var rows = ModelPages.Filter(index, filter);
        if (!paged)
            return Api.Json(rows);
        IndexPage page;
        try
        {
            page = ModelPages.PageIndex(rows, cursor, size);
        }
        catch (FormatException ex)
        {
            return Api.BadRequest(ex.Message);
        }

        if (page.Next is { } next)
            context.Response.Headers.Link = "<" + NextUrl(context.Request, next) + ">; rel=\"next\"";
        return Api.Json(page.Items);
    });

    /// <summary>
    /// Element documents in pages, for external systems that read the whole model: the elements <paramref name="ids"/> names, or every
    /// element, narrowed by the index filters, by (kind, name, id), each document trimmed to <paramref name="fields"/> when given.
    /// </summary>
    /// <param name="ids">Comma-separated element or sub-element ids (at most 1000).</param>
    /// <param name="kind">Only this kind.</param>
    /// <param name="package">Only elements directly in this package (id or name).</param>
    /// <param name="tag">Only elements with this tag.</param>
    /// <param name="category">Only elements in this category.</param>
    /// <param name="stereotype">Only elements with this stereotype.</param>
    /// <param name="query">Only elements whose name contains this text, ignoring case.</param>
    /// <param name="fields">Comma-separated top-level members to keep in each document (<c>id</c> and <c>kind</c> always kept).</param>
    /// <param name="cursor">The previous page's <c>next</c>.</param>
    /// <param name="limit">The page size, 1 to 1000 (default 100).</param>
    /// <param name="context">The request.</param>
    /// <param name="store">The model store.</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>200 with the page, or 400.</returns>
    /// <param name="snapshots">The snapshots: <c>?snapshot=&lt;id&gt;</c> reads one, read-only, instead of the working model.</param>
    [HttpGet("/api/model/elements")]
    public static Task<IResult> List(string? ids, string? kind, string? package, string? tag, string? category, string? stereotype, string? query,
        string? fields, string? cursor, string? limit, HttpContext context, ModelStore store, SnapshotLibrary snapshots, CancellationToken ct) => Api.GuardAsync(context, async () =>
    {
        var asOf = await SnapshotEndpoints.AsOfAsync(context, snapshots, ct).ConfigureAwait(false);
        if (asOf.Problem is { } missing)
            return missing;
        store = asOf.Store ?? store;
        ArgumentNullException.ThrowIfNull(store);
        if (!ModelPages.TryParseLimit(limit, out var size, out var limitError))
            return Api.BadRequest(limitError!);
        var idList = ModelPages.SplitList(ids);
        if (idList is not null && idList.Count > ModelPages.MaxLimit)
            return Api.BadRequest($"At most {ModelPages.MaxLimit} ids can be read at once; {idList.Count} were given.");
        if (idList is not null && idList.Any(id => !Api.IsUlid(id)))
            return Api.BadRequest("ids must be element or sub-element ids (uppercase ULIDs), separated by commas.");
        var snapshot = await store.GetSnapshotAsync(ct).ConfigureAwait(false);
        try
        {
            return Api.Json(ModelPages.ReadElements(snapshot, idList, new ElementFilter(kind, package, tag, category, stereotype, query), ModelPages.SplitList(fields), cursor, size));
        }
        catch (FormatException ex)
        {
            return Api.BadRequest(ex.Message);
        }
    });

    /// <summary>The kinds present in the model with their counts, and per package with <c>by=package</c>.</summary>
    /// <param name="by"><c>kind</c> (the default) or <c>package</c>.</param>
    /// <param name="context">The request.</param>
    /// <param name="store">The model store.</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>200 with the counts, or 400.</returns>
    /// <param name="snapshots">The snapshots: <c>?snapshot=&lt;id&gt;</c> reads one, read-only, instead of the working model.</param>
    [HttpGet("/api/model/kinds")]
    public static Task<IResult> Kinds(string? by, HttpContext context, ModelStore store, SnapshotLibrary snapshots, CancellationToken ct) => Api.GuardAsync(context, async () =>
    {
        var asOf = await SnapshotEndpoints.AsOfAsync(context, snapshots, ct).ConfigureAwait(false);
        if (asOf.Problem is { } missing)
            return missing;
        store = asOf.Store ?? store;
        ArgumentNullException.ThrowIfNull(store);
        if (by is not (null or "" or "kind" or "package"))
            return Api.BadRequest($"by must be kind or package, not '{by}'.");
        var snapshot = await store.GetSnapshotAsync(ct).ConfigureAwait(false);
        return Api.Json(ModelPages.Kinds(snapshot.Summaries(), by == "package"));
    });

    /// <summary>
    /// The resolved model as flat records, in pages: entities with their attributes resolved, relations, processes, databases (their
    /// views) and the other kinds, what templates read. A model with errors returns no records and the errors, unless its only errors
    /// are pending migration facts (MQ4101), which return records.
    /// </summary>
    /// <param name="scope"><c>all</c> (the default), or one kind's plural (<c>entities</c>, <c>databases</c>, <c>tables</c>, ...).</param>
    /// <param name="database">A database id: only what is mapped to it, that database and its tables.</param>
    /// <param name="cursor">The previous page's <c>next</c>.</param>
    /// <param name="limit">The page size, 1 to 1000 (default 100).</param>
    /// <param name="context">The request.</param>
    /// <param name="store">The model store.</param>
    /// <param name="generation">The generation service.</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>200 with the page, 400, or 404 for a database id that names no database.</returns>
    /// <param name="snapshots">The snapshots: <c>?snapshot=&lt;id&gt;</c> reads one, read-only, instead of the working model.</param>
    [HttpGet("/api/model/resolved")]
    public static Task<IResult> Resolved(string? scope, string? database, string? cursor, string? limit, HttpContext context, ModelStore store,
        GenerationService generation, SnapshotLibrary snapshots, CancellationToken ct) => Api.GuardAsync(context, async () =>
    {
        var asOf = await SnapshotEndpoints.AsOfAsync(context, snapshots, ct).ConfigureAwait(false);
        if (asOf.Problem is { } missing)
            return missing;
        store = asOf.Store ?? store;
        generation = asOf.Generation ?? generation;
        ArgumentNullException.ThrowIfNull(store);
        ArgumentNullException.ThrowIfNull(generation);
        if (!ModelPages.TryParseLimit(limit, out var size, out var limitError))
            return Api.BadRequest(limitError!);
        var name = string.IsNullOrEmpty(scope) ? "all" : scope;
        if (!ResolvedRecords.ScopeNames.Contains(name, StringComparer.Ordinal))
            return Api.BadRequest($"scope must be one of {string.Join(", ", ResolvedRecords.ScopeNames)}, not '{scope}'.");
        if (!string.IsNullOrEmpty(database))
        {
            var document = await store.GetElementAsync(database, ct).ConfigureAwait(false);
            if (document is null)
                return Api.NotFound("database", database);
            if (document.Element.Id != database || document.Element.KindName != "database")
                return Api.NotFound("database", database, "not-a-database");
        }

        try
        {
            return Api.Json(await generation.GetResolvedAsync(new ResolvedQuery(name, database, cursor, size), ct).ConfigureAwait(false));
        }
        catch (FormatException ex)
        {
            return Api.BadRequest(ex.Message);
        }
    });

    /// <summary>
    /// The JSON Schema of the resolved model's pages (<c>resolved-model.json</c>, the contract every page names in <c>contract</c> and
    /// <c>schema</c>), or with <c>scope</c> the schema of that scope's pages: its record and only what the record reaches.
    /// </summary>
    /// <param name="scope"><c>all</c> (the default: the whole schema), or a scope of <c>getResolvedModel</c>.</param>
    /// <param name="context">The request.</param>
    /// <returns>200 with the schema, or 400 for an unknown scope.</returns>
    [HttpGet("/api/model/resolved/schema")]
    public static IResult ResolvedSchema(string? scope, HttpContext context) => Api.Guard(context, () =>
    {
        var name = string.IsNullOrEmpty(scope) ? "all" : scope;
        if (!ResolvedRecords.ScopeNames.Contains(name, StringComparer.Ordinal))
            return Api.BadRequest($"scope must be one of {string.Join(", ", ResolvedRecords.ScopeNames)}, not '{scope}'.");
        return Results.Text(ResolvedContract.SchemaText(name), "application/json", System.Text.Encoding.UTF8);
    });

    /// <summary>The request's URL with <c>cursor</c> set to the next page's.</summary>
    private static string NextUrl(HttpRequest request, string next)
    {
        var query = request.Query.Where(q => q.Key != "cursor").SelectMany(q => q.Value.Select(v => KeyValuePair.Create(q.Key, v)))
            .Append(KeyValuePair.Create("cursor", (string?)next));
        return request.Path + QueryString.Create(query).ToUriComponent();
    }

    /// <summary>The documents of up to 200 element or sub-element ids, from one snapshot (E5b).</summary>
    /// <param name="context">The request.</param>
    /// <param name="store">The model store.</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>200 with the documents and the ids that matched nothing, or 400.</returns>
    /// <param name="snapshots">The snapshots: <c>?snapshot=&lt;id&gt;</c> reads one, read-only, instead of the working model.</param>
    [HttpPost("/api/model/elements/read")]
    public static Task<IResult> Read(HttpContext context, ModelStore store, SnapshotLibrary snapshots, CancellationToken ct) => Api.GuardAsync(context, async () =>
    {
        var asOf = await SnapshotEndpoints.AsOfAsync(context, snapshots, ct).ConfigureAwait(false);
        if (asOf.Problem is { } missing)
            return missing;
        store = asOf.Store ?? store;
        ArgumentNullException.ThrowIfNull(context);
        ArgumentNullException.ThrowIfNull(store);
        var (request, error) = await Api.ReadJsonAsync<ElementReadRequest>(context.Request, null, ct).ConfigureAwait(false);
        if (error is not null)
            return error;
        if (request!.Ids is not { } ids)
            return Api.BadRequest("ids is required.");
        if (ids.Count > ModelReads.MaxReadIds)
            return Api.BadRequest($"At most {ModelReads.MaxReadIds} ids can be read at once; {ids.Count} were given.");
        if (ids.Any(id => !Api.IsUlid(id)))
            return Api.BadRequest("ids must be element or sub-element ids (uppercase ULIDs).");
        return Api.Json(await store.ReadElementsAsync(ids, ct).ConfigureAwait(false));
    });

    /// <summary>Creates an element; a missing top-level id is assigned by the engine.</summary>
    /// <param name="context">The request.</param>
    /// <param name="store">The model store.</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>201 with the save result, 422 or 400.</returns>
    [HttpPost("/api/model/elements")]
    public static Task<IResult> Create(HttpContext context, ModelStore store, CancellationToken ct) => Api.GuardAsync(context, async () =>
    {
        ArgumentNullException.ThrowIfNull(context);
        ArgumentNullException.ThrowIfNull(store);
        if (Api.Require(context, "editor") is { } forbidden)
            return forbidden;
        var (body, error) = await Api.ReadBodyAsync(context.Request, ct).ConfigureAwait(false);
        if (error is not null)
            return error;
        var result = await store.CreateAsync(body, ChangeSource.Editor, ct).ConfigureAwait(false);
        if (result.Outcome == SaveOutcome.Saved)
        {
            Api.SetETag(context, result.Hash);
            context.Response.Headers.Location = "/api/model/elements/" + result.Id;
        }

        return Api.Json(result, Api.StatusOf(result.Outcome, created: true));
    });

    /// <summary>One element with its hash as ETag; a sub-element id returns the document that holds it.</summary>
    /// <param name="id">The element or sub-element id.</param>
    /// <param name="context">The request.</param>
    /// <param name="store">The model store.</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>200, 304 (the hash in <c>If-None-Match</c>) or 404.</returns>
    /// <param name="snapshots">The snapshots: <c>?snapshot=&lt;id&gt;</c> reads one, read-only, instead of the working model.</param>
    [HttpGet("/api/model/elements/{id}")]
    public static Task<IResult> Get(string id, HttpContext context, ModelStore store, SnapshotLibrary snapshots, CancellationToken ct) => Api.GuardAsync(context, async () =>
    {
        var asOf = await SnapshotEndpoints.AsOfAsync(context, snapshots, ct).ConfigureAwait(false);
        if (asOf.Problem is { } missing)
            return missing;
        store = asOf.Store ?? store;
        ArgumentNullException.ThrowIfNull(context);
        ArgumentNullException.ThrowIfNull(store);
        var document = await store.GetElementAsync(id, ct).ConfigureAwait(false);
        if (document is null)
            return Api.NotFound("element", id);
        Api.SetETag(context, document.Hash);
        context.Response.Headers.CacheControl = "no-store";
        if (Api.TryReadTag(context.Request.Headers.IfNoneMatch.ToString(), out var seen) && seen == document.Hash)
            return Results.StatusCode(StatusCodes.Status304NotModified);
        return Api.Json(document);
    });

    /// <summary>Saves an element with <c>If-Match</c>; a rename moves the file in the same save.</summary>
    /// <param name="id">The element id (the body's id must be the same).</param>
    /// <param name="context">The request.</param>
    /// <param name="store">The model store.</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>200, 409, 422, 404, 428 or 400.</returns>
    [HttpPut("/api/model/elements/{id}")]
    public static Task<IResult> Save(string id, HttpContext context, ModelStore store, CancellationToken ct) => Api.GuardAsync(context, () => SaveAsync(id, context, store, ct));

    /// <summary>
    /// Deletes an element with <c>If-Match</c>. <paramref name="resolution"/> is bound as a string and mapped here: absent or <c>refuse</c>
    /// refuses while others reference it, <c>remove-references</c> clears optional references, <c>delete-dependents</c> also removes or
    /// deletes what cannot exist without the element, in the same change (the host binds enum parameters by member name, not by the
    /// engine's JSON names).
    /// </summary>
    /// <param name="id">The element id.</param>
    /// <param name="resolution"><c>refuse</c>, <c>remove-references</c> or <c>delete-dependents</c>.</param>
    /// <param name="context">The request.</param>
    /// <param name="store">The model store.</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>200, 409, 422, 404, 428 or 400.</returns>
    [HttpDelete("/api/model/elements/{id}")]
    public static Task<IResult> Delete(string id, string? resolution, HttpContext context, ModelStore store, CancellationToken ct) => Api.GuardAsync(context, async () =>
    {
        ArgumentNullException.ThrowIfNull(context);
        ArgumentNullException.ThrowIfNull(store);
        if (Api.Require(context, "editor") is { } forbidden)
            return forbidden;
        if (ParseResolution(resolution, DeleteResolution.Refuse) is not { } mode)
            return Api.BadRequest(ResolutionError(resolution));
        if (!Api.TryGetIfMatch(context.Request, out var expected))
            return Api.PreconditionRequired();
        var result = await store.DeleteAsync(id, expected, mode, ChangeSource.Editor, ct).ConfigureAwait(false);
        return Api.Json(result, Api.StatusOf(result.Outcome));
    });

    /// <summary>
    /// What deleting the element would do with <paramref name="resolution"/> (default <c>delete-dependents</c>): the elements deleted
    /// with it, the references cleared, the parts removed, what blocks it, with names from the index. Nothing is written.
    /// </summary>
    /// <param name="id">The element id.</param>
    /// <param name="resolution"><c>refuse</c>, <c>remove-references</c> or <c>delete-dependents</c>.</param>
    /// <param name="context">The request.</param>
    /// <param name="store">The model store.</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>200 with the plan, 404 or 400.</returns>
    [HttpGet("/api/model/elements/{id}/delete-plan")]
    public static Task<IResult> DeletePlan(string id, string? resolution, HttpContext context, ModelStore store, CancellationToken ct) => Api.GuardAsync(context, async () =>
    {
        ArgumentNullException.ThrowIfNull(store);
        if (ParseResolution(resolution, DeleteResolution.DeleteDependents) is not { } mode)
            return Api.BadRequest(ResolutionError(resolution));
        if (await store.GetElementAsync(id, ct).ConfigureAwait(false) is not { } document || document.Element.Id != id)
            return Api.NotFound("element", id);
        return Api.Json(await store.GetDeletePlanAsync([id], mode, ct).ConfigureAwait(false));
    });

    /// <summary>The combined plan of deleting several elements in one batch (the explorer's bulk delete).</summary>
    /// <param name="context">The request: <c>{ "ids": [...], "resolution": "delete-dependents" }</c>.</param>
    /// <param name="store">The model store.</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>200 with the plan (unknown ids are refused in it), or 400.</returns>
    [HttpPost("/api/model/delete-plan")]
    public static Task<IResult> BulkDeletePlan(HttpContext context, ModelStore store, CancellationToken ct) => Api.GuardAsync(context, async () =>
    {
        ArgumentNullException.ThrowIfNull(context);
        ArgumentNullException.ThrowIfNull(store);
        var (request, error) = await Api.ReadJsonAsync<DeletePlanRequest>(context.Request, null, ct).ConfigureAwait(false);
        if (error is not null)
            return error;
        if (request?.Ids is not { Count: > 0 } ids || ids.Count > ModelReads.MaxReadIds || ids.Any(id => !Api.IsUlid(id)))
            return Api.BadRequest($"ids must list 1 to {ModelReads.MaxReadIds} element ids (uppercase ULIDs).");
        if (ParseResolution(request.Resolution, DeleteResolution.DeleteDependents) is not { } mode)
            return Api.BadRequest(ResolutionError(request.Resolution));
        return Api.Json(await store.GetDeletePlanAsync(ids, mode, ct).ConfigureAwait(false));
    });

    private static DeleteResolution? ParseResolution(string? resolution, DeleteResolution fallback) => resolution switch
    {
        null or "" => fallback,
        "refuse" => DeleteResolution.Refuse,
        "remove-references" => DeleteResolution.RemoveReferences,
        "delete-dependents" => DeleteResolution.DeleteDependents,
        _ => null,
    };

    private static string ResolutionError(string? resolution) =>
        $"resolution must be 'refuse', 'remove-references' or 'delete-dependents', not '{resolution}'.";

    /// <summary>
    /// An atomic multi-element change: parsed against <c>batch.json</c> before any disk access, then applied all or nothing; or, with
    /// <paramref name="dryRun"/> <c>true</c>, previewed as <c>apply_batch</c> previews it (with the impact's packs), writing nothing.
    /// </summary>
    /// <param name="dryRun"><c>true</c>: only preview (the preview, with the status its outcome gives); absent or <c>false</c>: apply.</param>
    /// <param name="restore"><c>true</c>: the batch puts back earlier versions of documents (the editor's undo and redo), so an error on a
    /// document its operations name, or a conflict of one with another document, is reported but does not refuse it
    /// (<see cref="ModelBatch.Restore"/>); absent or <c>false</c>: every error the batch adds refuses it.</param>
    /// <param name="context">The request.</param>
    /// <param name="store">The model store.</param>
    /// <param name="generation">The generation service (the preview's impact).</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>200, 409, 404, 422 or 400.</returns>
    [HttpPost("/api/model/batch")]
    public static Task<IResult> Batch(string? dryRun, string? restore, HttpContext context, ModelStore store, GenerationService generation, CancellationToken ct) => Api.GuardAsync(context, async () =>
    {
        ArgumentNullException.ThrowIfNull(context);
        ArgumentNullException.ThrowIfNull(store);
        ArgumentNullException.ThrowIfNull(generation);
        if (Api.Require(context, "editor") is { } forbidden)
            return forbidden;
        if (dryRun is not (null or "" or "true" or "false"))
            return Api.BadRequest($"dryRun must be true or false, not '{dryRun}'.");
        if (restore is not (null or "" or "true" or "false"))
            return Api.BadRequest($"restore must be true or false, not '{restore}'.");
        var (body, error) = await Api.ReadBodyAsync(context.Request, ct).ConfigureAwait(false);
        if (error is not null)
            return error;
        var parsed = store.ParseBatch(body);
        if (parsed.Batch is null)
            return Api.Json(parsed, StatusCodes.Status422UnprocessableEntity);
        var batch = parsed.Batch with { Restore = restore == "true" };
        if (dryRun == "true")
        {
            var preview = await generation.PreviewBatchAsync(batch, ct).ConfigureAwait(false);
            var files = preview.Files.Select(f => new BatchPreviewFile(f.Path, f.Action, f.Id, f.Kind, f.Name, f.BeforeHash, null, null) { Diff = f.Diff }).ToList();
            // The status follows the outcome, as an apply's and the rows import's dry run's do (bulk-editing-design.md decision 6).
            return Api.Json(preview with { Files = files }, Api.StatusOf(preview.Outcome));
        }

        var result = await store.ApplyBatchAsync(batch, ChangeSource.Editor, ct).ConfigureAwait(false);
        return Api.Json(result, Api.StatusOf(result.Outcome));
    });

    /// <summary>
    /// A row set (docs/engineering/rows-design.md): the elements of a kind, or the items of one of its lists, as flat rows of
    /// <c>@id</c>, <c>@parent</c>, <c>@hash</c> and field paths, in CSV (the default) or JSON, narrowed by the element-page filters.
    /// </summary>
    /// <param name="kind">The kind (required): an element kind, <c>custom</c> or <c>custom:&lt;type&gt;</c>.</param>
    /// <param name="list">For list rows, the list (<c>attributes</c>, <c>members</c>...).</param>
    /// <param name="fields">Comma-separated field paths; absent for the default columns.</param>
    /// <param name="format"><c>csv</c> (the default) or <c>json</c>.</param>
    /// <param name="ids">Comma-separated element or sub-element ids.</param>
    /// <param name="package">Only elements directly in this package (id or name).</param>
    /// <param name="tag">Only elements with this tag.</param>
    /// <param name="category">Only elements in this category.</param>
    /// <param name="stereotype">Only elements with this stereotype.</param>
    /// <param name="query">Only elements whose name contains this text, ignoring case.</param>
    /// <param name="limit">For a paged JSON export, the most elements per page, 1 to 1000 (default 100 when only <paramref name="cursor"/>
    /// is given).</param>
    /// <param name="cursor">For a paged JSON export, the previous page's <c>next</c>.</param>
    /// <param name="nested"><c>true</c>: with <paramref name="package"/>, also the packages under it, at any depth.</param>
    /// <param name="context">The request.</param>
    /// <param name="generation">The generation service.</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>200 with the text, or 400.</returns>
    [HttpGet("/api/model/rows")]
    public static Task<IResult> ExportRows(string? kind, string? list, string? fields, string? format, string? ids, string? package, string? tag, string? category,
        string? stereotype, string? query, string? limit, string? cursor, string? nested, HttpContext context, GenerationService generation, CancellationToken ct) =>
        Api.GuardAsync(context, async () =>
    {
        ArgumentNullException.ThrowIfNull(generation);
        if (nested is not (null or "" or "true" or "false"))
            return Api.BadRequest($"nested must be true or false, not '{nested}'.");
        var idList = ModelPages.SplitList(ids);
        if (idList is not null && idList.Any(id => !Api.IsUlid(id)))
            return Api.BadRequest("ids must be element or sub-element ids (uppercase ULIDs), separated by commas.");
        int? size = null;
        if (!string.IsNullOrEmpty(limit))
        {
            if (!ModelPages.TryParseLimit(limit, out var parsed, out var limitError))
                return Api.BadRequest(limitError!);
            size = parsed;
        }

        format = string.IsNullOrEmpty(format) ? "csv" : format;
        try
        {
            var rows = await generation.ExportRowsAsync(new RowSetQuery(kind ?? "", string.IsNullOrEmpty(list) ? null : list, ModelPages.SplitList(fields),
                new ElementFilter(null, package, tag, category, stereotype, query), idList, string.IsNullOrEmpty(cursor) ? null : cursor, size, nested == "true"), format, ct).ConfigureAwait(false);
            return Results.Text(rows.Content, format == "csv" ? "text/csv; charset=utf-8" : "application/json; charset=utf-8");
        }
        catch (FormatException ex)
        {
            return Api.BadRequest(ex.Message);
        }
    });

    /// <summary>
    /// Previews (<c>dryRun</c>, the default) or applies a row-set import: each row is compared with the model and every change runs as
    /// one batch, all or nothing. The body is <c>{ "content": "&lt;CSV text&gt;" }</c> or the JSON row set itself; or, for several row
    /// sets in one batch, <c>{ "sets": [ ... ] }</c>, each set naming its own kind and list (then the query has neither).
    /// </summary>
    /// <param name="kind">The kind (required).</param>
    /// <param name="list">For list rows, the list.</param>
    /// <param name="dryRun">Only preview (default true).</param>
    /// <param name="context">The request.</param>
    /// <param name="generation">The generation service.</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>200, 409, 422, 404 or 400.</returns>
    [HttpPost("/api/model/rows")]
    public static Task<IResult> ImportRows(string? kind, string? list, string? dryRun, HttpContext context, GenerationService generation, CancellationToken ct) =>
        Api.GuardAsync(context, async () =>
    {
        ArgumentNullException.ThrowIfNull(context);
        ArgumentNullException.ThrowIfNull(generation);
        if (Api.Require(context, "editor") is { } forbidden)
            return forbidden;
        var (body, error) = await Api.ReadBodyAsync(context.Request, ct).ConfigureAwait(false);
        if (error is not null)
            return error;
        string content;
        string format;
        IReadOnlyList<RowImportSet>? sets = null;
        try
        {
            using var document = System.Text.Json.JsonDocument.Parse(body);
            var root = document.RootElement;
            if (root.ValueKind == System.Text.Json.JsonValueKind.Object && root.TryGetProperty("sets", out var many))
            {
                if (!string.IsNullOrEmpty(kind) || !string.IsNullOrEmpty(list))
                    return Api.BadRequest("With sets, each set names its kind and list; leave kind and list out of the query.");
                sets = ModelRows.ReadSets(many);
                (content, format) = ("", "");
            }
            else if (root.ValueKind == System.Text.Json.JsonValueKind.Object && root.TryGetProperty("content", out var text) && text.ValueKind == System.Text.Json.JsonValueKind.String)
                (content, format) = (text.GetString()!, "csv");
            else if (root.ValueKind == System.Text.Json.JsonValueKind.Object && root.TryGetProperty("columns", out _))
                (content, format) = (System.Text.Encoding.UTF8.GetString(body!), "json");
            else
                return Api.BadRequest("The body is { \"content\": \"<CSV text>\" } or a JSON row set { \"columns\": [...], \"rows\": [...] }.");
        }
        catch (System.Text.Json.JsonException ex)
        {
            return Api.BadRequest(ex.Message);
        }
        catch (FormatException ex)
        {
            return Api.BadRequest(ex.Message);
        }

        try
        {
            var result = sets is not null
                ? await generation.ImportRowsAsync(sets, dryRun != "false", ChangeSource.Editor, ct).ConfigureAwait(false)
                : await generation.ImportRowsAsync(new RowImportRequest(kind ?? "", string.IsNullOrEmpty(list) ? null : list, content, format, dryRun != "false"),
                    ChangeSource.Editor, ct).ConfigureAwait(false);
            return Api.Json(result, Api.StatusOf(result.Outcome));
        }
        catch (FormatException ex)
        {
            return Api.BadRequest(ex.Message);
        }
    });

    /// <summary>
    /// Rewrites model files in canonical form (<c>maquettiste format</c> from the editor): <c>paths</c> absent means every model file
    /// and <c>maquettiste.json</c>. A path that is not a model file refuses the whole request (400) and nothing is written. The rewrite
    /// goes through the store, so <c>model.changed</c> follows, and <c>project.changed</c> when <c>maquettiste.json</c> was rewritten.
    /// </summary>
    /// <param name="context">The request: <c>{ "paths": [...] }</c> or no body.</param>
    /// <param name="store">The model store.</param>
    /// <param name="events">The publisher.</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>200 with the files rewritten and skipped, or 400.</returns>
    [HttpPost("/api/model/format")]
    public static Task<IResult> Format(HttpContext context, ModelStore store, EditorEvents events, CancellationToken ct) => Api.GuardAsync(context, async () =>
    {
        ArgumentNullException.ThrowIfNull(context);
        ArgumentNullException.ThrowIfNull(store);
        ArgumentNullException.ThrowIfNull(events);
        if (Api.Require(context, "editor") is { } forbidden)
            return forbidden;
        var (request, error) = await Api.ReadJsonAsync(context.Request, new ModelFormatRequest(null), ct).ConfigureAwait(false);
        if (error is not null)
            return error;
        if (request!.Paths is { Count: > MaxFormatPaths } many)
            return Api.BadRequest($"At most {MaxFormatPaths} paths can be formatted at once; {many.Count} were given.");
        var result = await store.FormatAsync(request.Paths, ChangeSource.Editor, ct).ConfigureAwait(false);
        if (result.Refused.Count > 0)
            return Api.BadRequest("Only model files can be formatted (maquettiste.json, model/**/*.json): " + string.Join(", ", result.Refused) + ".");
        var settings = await store.GetSettingsAsync(ct).ConfigureAwait(false);
        if (result.Formatted.Contains(settings.Path, StringComparer.Ordinal))
            await events.OnSettingsChangedAsync(settings.Hash, ct).ConfigureAwait(false);
        return Api.Json(result);
    });

    private const int MaxFormatPaths = 1000;

    /// <summary>Every reference to the element or one of its sub-elements from another element.</summary>
    /// <param name="context">The request.</param>
    /// <param name="id">The element or sub-element id.</param>
    /// <param name="store">The model store.</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>200 or 404.</returns>
    /// <param name="snapshots">The snapshots: <c>?snapshot=&lt;id&gt;</c> reads one, read-only, instead of the working model.</param>
    [HttpGet("/api/model/references/{id}")]
    public static Task<IResult> References(HttpContext context, string id, ModelStore store, SnapshotLibrary snapshots, CancellationToken ct) => Api.GuardAsync(context, async () =>
    {
        var asOf = await SnapshotEndpoints.AsOfAsync(context, snapshots, ct).ConfigureAwait(false);
        if (asOf.Problem is { } missing)
            return missing;
        store = asOf.Store ?? store;
        ArgumentNullException.ThrowIfNull(store);
        if (await store.GetElementAsync(id, ct).ConfigureAwait(false) is null)
            return Api.NotFound("element", id);
        return Api.Json(await store.GetReferencesAsync(id, ct).ConfigureAwait(false));
    });

    /// <summary>
    /// One expression's text, type, JavaScript and PostgreSQL text, and with values its answer (next-phase-3-design.md section 3.1; the
    /// MCP tool <c>preview_expression</c>): a stored one, or text at a site. Reads that element only and writes nothing.
    /// </summary>
    /// <param name="context">The request: <c>{ element, at, text, site, database, values }</c>.</param>
    /// <param name="store">The model store.</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>200 with the preview, 404 for an element that does not exist, or 400.</returns>
    [HttpPost("/api/model/expressions/preview")]
    public static Task<IResult> PreviewExpression(HttpContext context, ModelStore store, CancellationToken ct) => Api.GuardAsync(context, async () =>
    {
        ArgumentNullException.ThrowIfNull(context);
        ArgumentNullException.ThrowIfNull(store);
        var (request, error) = await Api.ReadJsonAsync<ExpressionPreviewRequest>(context.Request, null, ct).ConfigureAwait(false);
        if (error is not null)
            return error;
        if (string.IsNullOrEmpty(request!.Element))
            return Api.BadRequest("element is required.");
        if (await store.GetElementAsync(request.Element, ct).ConfigureAwait(false) is null)
            return Api.NotFound("element", request.Element);
        try
        {
            return Api.Json(await store.PreviewExpressionAsync(request, ct).ConfigureAwait(false));
        }
        catch (ArgumentException ex)
        {
            return Api.BadRequest(ex.Message.Split(" (Parameter", 2)[0]);
        }
    });

    /// <summary>The save both <c>PUT /api/model/elements/{id}</c> and <c>PUT /api/diagrams/{id}</c> run.</summary>
    /// <param name="id">The element id.</param>
    /// <param name="context">The request.</param>
    /// <param name="store">The model store.</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>The result.</returns>
    public static async Task<IResult> SaveAsync(string id, HttpContext context, ModelStore store, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        ArgumentNullException.ThrowIfNull(store);
        if (Api.Require(context, "editor") is { } forbidden)
            return forbidden;
        if (!Api.TryGetIfMatch(context.Request, out var expected))
            return Api.PreconditionRequired();
        var (body, error) = await Api.ReadBodyAsync(context.Request, ct).ConfigureAwait(false);
        if (error is not null)
            return error;
        var result = await store.SaveAsync(id, body, expected, ChangeSource.Editor, ct).ConfigureAwait(false);
        if (result.Outcome == SaveOutcome.Saved)
            Api.SetETag(context, result.Hash);
        return Api.Json(result, Api.StatusOf(result.Outcome));
    }
}

/// <summary>The body of <c>POST /api/model/delete-plan</c>.</summary>
/// <param name="Ids">The elements to delete, at most 200.</param>
/// <param name="Resolution"><c>refuse</c>, <c>remove-references</c> or <c>delete-dependents</c> (the default).</param>
public sealed record DeletePlanRequest(IReadOnlyList<string>? Ids, string? Resolution);

/// <summary>The body of <c>POST /api/model/elements/read</c> (E5b).</summary>
/// <param name="Ids">Element or sub-element ids, at most 200.</param>
public sealed record ElementReadRequest(IReadOnlyList<string>? Ids);

/// <summary>The body of <c>POST /api/model/format</c>.</summary>
/// <param name="Paths">Repo-relative model files, at most 1000; absent for every model file and <c>maquettiste.json</c>.</param>
public sealed record ModelFormatRequest(IReadOnlyList<string>? Paths);
