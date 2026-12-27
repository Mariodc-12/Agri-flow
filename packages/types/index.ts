// Do NOT import PrismaClient here.
// Only export the plain data shapes.

export interface Farmer {
  id: string;
  name: string;
  location: string;
  createdAt: Date;
}

// Any other shared interfaces go here