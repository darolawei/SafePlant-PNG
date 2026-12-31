# SafePlant PNG

SafePlant PNG runs on React and a local Node.js server.

## Run in IntelliJ IDEA (Windows)

1. Extract the ZIP, and open the **SafePlant-PNG** folder in IntelliJ.
2. Install Node.js 20.19 or newer (Node.js 22 LTS or newer recommended).
3. Open IntelliJ's **Terminal** in this folder.
4. To run the included compiled version immediately, type:

   ```powershell
   node server/index.js
   ```

   Open **http://localhost:3000** in your browser. Run npm ci first if the server dependencies are missing.

5. To edit the React source and rebuild, instead run:

   ```powershell
   npm ci
   npm start
   ```

   The initial npm installation requires an internet connection. After an edit, stop the running server with Ctrl+C and run npm start again.

Farmers can register with their name, province, email and password (12 or more characters). The Advisor tab is for authorised staff sign-in only.

A trusted server operator can provision each advisor from the project directory while the app runs. Replace the example email and name.

```powershell
node server/index.js --add-advisor "staff@example.org" "Staff Name"
```

Save the generated password immediately and deliver it privately to that staff member. It is displayed once. Protect access to the server directory and data/staff.json. Old invitation codes cannot create accounts.

## Project files

- `src/App.jsx` — React shell, original screen layouts and interactions
- `src/template.js` — converts preserved screen templates into React elements
- `src/styles.css` — original CSS
- `src/model.js` — original bundled forecast model, crop data and map
- `server/index.js` — local Node.js HTTP server and JSON API
- `server/database.js` — original sample data and synchronization logic
- `public/sw.js` — caches the local application for offline reload
- `dist/` — compiled application, ready to run
- `tests/` — automated model and API tests

The server stores account hashes and farm records in data/demo-db.json. Existing demo profiles remain separate from new accounts. Sessions expire after eight hours or a server restart. Refreshing the page requires signing in again. Queued farmer changes remain in local browser storage until synced. Use a trusted device.

This local prototype includes sample data. Email verification, password recovery and real payments are unavailable. See the monitoring notes below for forecast coverage.

## Test

```powershell
npm test
```



## Weather and farm monitoring

Use Node.js 22 or 24 with npm ci and npm start. The app runs on 127.0.0.1. Use a single server process per data folder.

- Sign in as a farmer and open Seven-day outlook. Each province starts with a named town. Use Farm location and soil to set the farm's coordinates from GPS or by hand. Verify the province in My details first. Saving a location rounds it to 0.01 degrees and allows forecast requests at that location. Choose Use town instead to remove the farm location. Weather requests send the rounded coordinates to Open-Meteo. They omit names, credentials and chat contents.
- The crop form shows a short-term screening result for dates overlapping the current week in the farm province. The historical simulation below covers the longer growing season. They have separate data sources. A registered crop in another province uses its own reference town. Other locations without a current forecast receive a caution. A recent dry-water or flood report takes priority over a favourable historical simulation. Weekly rain exceeding seven days of the crop model's monthly wet limit (scaled by 7/30.4) triggers a provisional drainage caution. Review the current Farm alerts and the PNG National Weather Service warnings before making decisions.
- Registered crops receive periodic screening based on stage, rainfall, heat, cold, soil and drainage settings, approximate crop demand and recent reports. Estimated demand uses reference evapotranspiration and simplified crop coefficients. Shortfall assumes 80 percent effective rain and approximate irrigation availability. Soil moisture is a gridded surface estimate. Root-zone water, plot drainage, actual yield and flood extent are unknown. Do not rely on this prototype alone for planting decisions.
- Use Report a problem to attach a crop image. The app resizes it on the device before uploading it to the report chat. This is for human review. The SafePlant Assistant classifies short English or Tok Pisin questions locally using example phrases and returns calculated guidance. It has no general-purpose diagnosis or pesticide recommendation capability.
- Advisors can expand Seven-day risk monitor to select a province, view monitored accounts, send a province notice or record an internal follow-up. Notices appear for seven days. Messages and Farm alerts are separate. Desktop alerts are opt-in while the app is running. A closed browser will not receive push alerts.
- Forecasts come from https://open-meteo.com/en/docs and https://open-meteo.com/en/docs/ensemble-api with PNG local dates in UTC+10. The 10th to 90th percentile spread of available GFS member totals describes model disagreement. The scheduler checks hourly and reuses forecasts for three hours. Forecasts expire at six hours or the start of a new local calendar day. Failed requests retry after five minutes on the next dashboard request. The app refreshes dashboard data every minute. SAFEPLANT_WEATHER=off disables scheduled updates only. With a custom SAFEPLANT_DATA_DIR forecasts are fetched on demand.
- Check last month's satellite rainfall requests the matching CHIRPS v3 monthly raster pixel from https://data.chc.ucsb.edu/products/CHIRPS/v3.0/monthly/global/cogs/ on demand. Publication delays and missing coastal pixels can prevent a reading. It is historical context, separate from the forecast. Official warnings are linked at https://www.pngmet.gov.pg/public-wx/warnings/ and require manual review.
- The embedded PostgreSQL database under data/outlooks stores forecast caches and the first screening of each crop per PNG calendar day. Keep it alongside the existing JSON database in backups.

## Offline farmer access

Run `npm ci` and `npm start`. Open http://127.0.0.1:3000/ on the host computer. Sign in online on a trusted device and wait for **Offline ready**. Use the browser install option or Safari's Add to Home Screen. Open the installed app online once and check readiness there too. For phones, serve the app through an HTTPS reverse proxy on the server machine and set SAFEPLANT_ORIGIN to the public HTTPS origin before starting Node.

Reopen the same site in the same browser profile and use the farmer password. The service worker caches the interface. Each farmer's encrypted IndexedDB record holds saved farm data and pending edits. Historical crop analysis works locally. Check the forecast date before acting. Live weather, new accounts and advisor access require connectivity.

Crops, profile edits, photo reports and messages sync automatically while the farm is unlocked and the server is reachable. After closing the app, reopen and sign in to resume. Sign in online again if the session expired or you signed out. Wait for pending changes to clear before clearing browser storage, since deleting or losing device data can destroy unsent work.

Signing out leaves the encrypted farm available offline. Choose **Remove saved farm and sign out** in My details before handing over a device. Run `npm run test:offline` with Microsoft Edge installed to check offline access and synchronization against a temporary database.
- After seven days, farmers can report whether they saw weather-related crop stress. Advisors must verify those observations. The monitor compares red flags against verified outcomes. The secondary nearest-neighbour estimate needs 30 verified observations of the same crop from at least five other farms. It shows stress counts among ten similar cases. This does not establish general accuracy. Overlapping weeks, reporting bias and sample farms can skew results. Use a clean data folder for a field pilot, hold out farms and future dates for testing, and have local agricultural specialists review thresholds and translations.

