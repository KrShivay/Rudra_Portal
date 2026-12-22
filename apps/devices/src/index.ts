// Production serves a static direct-visit page and exposes routes through federation.
if (process.env.NODE_ENV !== "production") void import("./standalone");
