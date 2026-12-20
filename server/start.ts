import "dotenv/config";
import app from "./index.js";
import { ensureAppReady } from "./bootstrap.js";

const port = Number(process.env.PORT ?? 4000);

ensureAppReady()
  .then(() => app.listen(port, () => console.log(`VELORA API listening on http://localhost:${port}`)))
  .catch((error) => {
    console.error("Could not start VELORA API:", error);
    process.exitCode = 1;
  });
