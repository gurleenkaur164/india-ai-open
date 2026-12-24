import * as z from "zod";
import { DIETS } from "./domain";

export const ProfileBody = z.object({
  name: z.string().trim().max(60).optional(),
  diet: z.enum(DIETS),
  allergens: z.array(z.string()).max(10).default([]),
  city: z.string().min(2),
  address: z.string().trim().max(200).optional(),
  budget: z.number().int().min(50).max(100000).default(500),
});

export const SignupBody = ProfileBody.extend({
  email: z.email().max(120),
  password: z.string().min(8).max(200),
});

export const LoginBody = z.object({ email: z.email(), password: z.string().min(1).max(200) });
