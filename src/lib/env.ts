/** Developer tools (quick login, switch user, reset to seed data) are available while running
    `next dev` only. Production builds (`next build`) never include them. */
export const DEV_TOOLS = process.env.NODE_ENV === "development";
