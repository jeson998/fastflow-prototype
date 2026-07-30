export type ProjectId = string;

export interface Project {
  id: ProjectId;
  name: string;
  color: string;
  isTeam: boolean;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}
