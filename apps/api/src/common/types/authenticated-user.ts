import type { UserRole } from '@seatharbor/shared';

export interface AuthenticatedUser {
  id: string;
  email?: string;
  name?: string;
  role: UserRole;
}
