const crypto = require('crypto');

let seed = process.env.SECRET_SEED;
if (!seed) {
  seed = crypto.randomBytes(32).toString('hex');
}
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin_' + crypto.createHash('sha256').update(seed).digest('hex').slice(0, 32);

module.exports = {
  FLAG: process.env.FLAG || 'nite{redacted_set_FLAG_env_var}',
  ADMIN_PASSWORD,
  CHALLENGE_HOST: process.env.CHALLENGE_HOST || 'localhost',
  PORT: parseInt(process.env.PORT) || 3000,
  SESSION_SECRET: process.env.SESSION_SECRET || crypto.createHash('sha256').update(seed + '-session').digest('hex'),
};
