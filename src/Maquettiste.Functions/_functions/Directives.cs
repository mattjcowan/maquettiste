// Package directives of the editor's functions (phase2-design.md section 3.1, PD19): the only file with #: lines. The committed
// version is the one in Directory.Build.props; the image's pack step rewrites the Maquettiste.Engine and Maquettiste.Mcp lines to the
// per-build version its local NuGet feed holds (PD24). The host swaps StaticSiteHost.Abstractions for its own copy, whatever the version says.
#:package Maquettiste.Engine@0.32.0
#:package Maquettiste.Mcp@0.32.0
#:package StaticSiteHost.Abstractions@*
