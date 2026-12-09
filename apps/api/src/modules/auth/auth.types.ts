export interface AuthenticatedAccount {
  accountId: string;
  email: string;
  role: "USER" | "ADMIN";
}
