import { connection, origin, secret } from "./config";
try {
	connection();
	origin();
	secret("auth");
} catch {
	console.error("Invalid database, origin or authentication configuration");
	process.exit(1);
}
