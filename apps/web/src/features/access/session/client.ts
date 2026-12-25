import { createAuthClient } from "better-auth/react";
export const auth = createAuthClient({ fetchOptions: { timeout: 12000 } });
