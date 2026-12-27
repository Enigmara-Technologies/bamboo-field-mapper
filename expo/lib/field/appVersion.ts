// Read from app.json itself, so the number shown and compared is the one this code was built with.
const config = require("../../app.json") as { expo?: { version?: string } };

/** The version of the app installed on this phone. Raise it in app.json with every release. */
export const APP_VERSION: string = config.expo?.version ?? "0.0.0";
