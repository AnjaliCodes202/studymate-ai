import dotenv from 'dotenv';
dotenv.config();

let dbName = "studymate";
try {
  if (process.env.MONGODB_URI) {
    dbName = new URL(process.env.MONGODB_URI).pathname.slice(1) || dbName;
  }
} catch (e) {
  // Ignore URL parse error
}

const config = {
  mongodb: {
    url: process.env.MONGODB_URI || "mongodb://localhost:27017/studymate",
    databaseName: dbName,
    options: {
    }
  },
  migrationsDir: "migrations",
  changelogCollectionName: "changelog",
  migrationFileExtension: ".js",
  useFileHash: false,
  moduleSystem: 'esm',
};

export default config;
