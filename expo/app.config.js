// Adds BST's Firebase Android file to the build when it is in this folder. Without it the app builds as before and
// says that phone alerts are not available in this version. Only google-services.json belongs here: the private
// Firebase service-account file stays with the website and must never be put into the app.
const fs = require("fs");
const path = require("path");

module.exports = ({ config }) => {
  const file = path.join(__dirname, "google-services.json");
  if (!fs.existsSync(file)) return config;
  return { ...config, android: { ...config.android, googleServicesFile: "./google-services.json" } };
};
