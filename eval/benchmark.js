#!/usr/bin/env node
// Pinned real-repository benchmark. Clones shallow commits, then scores them.
// Sets NODE_ENV before the scanner's logger is imported.

process.env.NODE_ENV = process.env.NODE_ENV || "test";

const { main } = await import("./benchmark-main.js");
const code = await main(process.argv.slice(2));
process.exit(code);
