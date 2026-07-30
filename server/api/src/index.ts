import { buildApp } from "./app";
import { Pool } from "pg";
import { InMemoryApiRepository, PostgresApiRepository } from "./repository";

const port = Number(process.env.PORT ?? 8787);
const repository = process.env.DATABASE_URL
  ? new PostgresApiRepository(new Pool({ connectionString: process.env.DATABASE_URL }))
  : new InMemoryApiRepository();
const app = buildApp(repository);
await app.listen({ port, host: "127.0.0.1" });
