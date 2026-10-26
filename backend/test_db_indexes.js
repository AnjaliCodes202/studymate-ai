import { Token } from './src/modules/auth/auth.model.js';
import { Semester } from './src/modules/semester/semester.model.js';

let passed = true;

const tokenIndexes = Token.schema.indexes();
const hasTtl = tokenIndexes.some(idx => idx[0].expiresAt && idx[1].expireAfterSeconds === 0);
if (!hasTtl) {
  console.log("  FAIL  Token schema missing TTL index on expiresAt");
  passed = false;
}

const semesterIndexes = Semester.schema.indexes();
const hasUnique = semesterIndexes.some(idx => idx[0].userId && idx[0].number && idx[1].unique === true);
if (!hasUnique) {
  console.log("  FAIL  Semester schema missing unique index on userId+number");
  passed = false;
}

if (passed) {
  console.log("  PASS  DB indexes correctly configured.");
  process.exit(0);
} else {
  process.exit(1);
}
