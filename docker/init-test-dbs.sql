-- Separate databases so integration tests and Playwright never touch dev data.
CREATE DATABASE prxmpt_test;
CREATE DATABASE prxmpt_e2e;
