import { Link } from "@tanstack/react-router";
import { ChevronRight, CalendarDays, Store, Ruler } from "lucide-react";
import { useWorkspace } from "../../access/session/useWorkspace";
import { labels } from "../../settings/units/model";
import { SewingMachine } from "@/ui/SewingMachine";
export function Dashboard() {
	const saved = useWorkspace();
	if (!saved?.onboarded || !saved.unit) return null;
	const today = new Intl.DateTimeFormat("en-IN", {
		timeZone: saved.zone,
		weekday: "long",
		day: "numeric",
		month: "long",
	}).format(new Date());
	return (
		<main className="dashboard">
			<p className="date">
				<CalendarDays size={18} />
				{today}
			</p>
			<h1>Welcome, {saved.tailor}</h1>
			<div className="workday">
				<div>
					<h2>Your order book is empty</h2>
					<p>Fittings and deliveries will appear here as you book work.</p>
				</div>
				<SewingMachine />
			</div>
			<h2>Your studio</h2>
			<div className="quick-links">
				<Link to="/studio" preload={false}>
					<Store />
					<span>
						Studio details<strong>{saved.studio}</strong>
					</span>
					<ChevronRight />
				</Link>
				<Link to="/settings" preload={false}>
					<Ruler />
					<span>
						Measurement units<strong>{labels[saved.unit]}</strong>
					</span>
					<ChevronRight />
				</Link>
			</div>
		</main>
	);
}
