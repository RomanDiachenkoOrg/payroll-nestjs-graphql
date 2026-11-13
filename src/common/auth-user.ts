import { Role } from './enums';

/** The authenticated principal attached to the request. */
export interface AuthUser {
  id: number;
  email: string;
  role: Role;
  employeeId: number | null;
  departmentId: number | null;
}

export interface JwtPayload {
  sub: number;
  email: string;
  role: Role;
}
