-- Separate databases so integration tests and Playwright never touch dev data.
CREATE DATABASE ai_usage_test;
CREATE DATABASE ai_usage_e2e;
