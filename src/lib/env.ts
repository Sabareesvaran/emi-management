/** Developer tools (quick login, switch user, reset to seed data) are available while running
    `next dev` only. Production builds (`next build`) never include them. */
export const DEV_TOOLS = process.env.NODE_ENV === "development";

/** TEMPORARY – "Reset data" link on the login page (all builds) to clear local data back to the seed data.
    Remove this flag and its block in src/app/login/page.tsx when no longer needed. */
export const TEMP_RESET_ON_LOGIN = true;
