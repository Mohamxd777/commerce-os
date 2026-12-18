# GitHub Pages frontend preview

The `pages.yml` workflow builds and deploys a read-only frontend preview on every push to `main`. Pages must use the GitHub Actions publishing source. The app is served under `/commerce-os/`; Vite's `VITE_BASE_PATH` sets asset paths.

The workflow sets `VITE_PREVIEW_MODE=true`. This displays explicitly labeled illustrative records without authentication, API calls, or persistent business changes. No database, local account, environment file, or credentials are published. The regular local build retains the complete authenticated application.

To test the Pages build in PowerShell:

```powershell
$env:VITE_PREVIEW_MODE='true'
$env:VITE_BASE_PATH='/commerce-os/'
npm.cmd run build
npm.cmd exec --workspace client -- vite preview
```

When a backend host is selected, configure the frontend API origin, the server CORS origin, and cookie behavior for the chosen domains before replacing this preview with the live application. GitHub Pages cannot run the Express server or PostgreSQL.
