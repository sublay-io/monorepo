export interface Rule {
  id: string;
  spaceId: string;
  title: string;
  description: string | null;
  order: number;
  lastApprovedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FetchSpaceRulesResponse {
  data: Rule[];
}

export interface ReorderRulesResponse {
  /** Every rule of the space, in its new order. */
  data: Rule[];
}
