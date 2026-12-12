/** Where the API runs, as this site's server reaches it. The browser asks for `/api` instead. */
export const API_ORIGIN = process.env.API_ORIGIN ?? "http://127.0.0.1:8000";
