const limits = new Map();

function throttle(windowMs) {
  return (req, res, next) => {
    const ip = req.ip || req.connection.remoteAddress;
    const now = Date.now();
    const record = limits.get(ip);

    if (record && now - record.timestamp < windowMs) {
      const waitSec = Math.ceil((windowMs - (now - record.timestamp)) / 1000);
      return res.status(429).render('report', {
        user: req.session,
        error: `Rate limited. Try again in ${waitSec} seconds.`,
        success: null,
      });
    }

    limits.set(ip, { timestamp: now });

    if (limits.size > 10000) {
      for (const [key, val] of limits) {
        if (now - val.timestamp > windowMs) limits.delete(key);
      }
    }

    next();
  };
}

module.exports = { throttle };
