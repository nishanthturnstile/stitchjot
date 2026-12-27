import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/ui/button";
import { lost } from "../access/session/Workspace";
import { failureReference } from "../clients/model";
import { formatDay } from "../orders/model";
import { planningAction } from "./api";
import { shiftDay, type ForecastRequest } from "./model";

export function useForecast(workspace: string, request: ForecastRequest | null) {
	return useQuery({
		queryKey: [workspace, "overview", "forecast", request],
		enabled: request !== null,
		gcTime: 0,
		networkMode: "always",
		retry: false,
		queryFn: async ({ signal }) => {
			const response = await planningAction({
				data: request!,
				signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
			});
			if (response.status === "denied") lost();
			return response;
		},
	});
}

export function Forecast({
	request,
	query,
	refreshOrder,
}: {
	request: ForecastRequest;
	query: ReturnType<typeof useForecast>;
	refreshOrder?: (() => Promise<boolean>) | undefined;
}) {
	const heading = useRef<HTMLHeadingElement>(null);
	const [refreshing, setRefreshing] = useState(false);
	const [refreshFailed, setRefreshFailed] = useState(false);
	const result = query.data;
	const projection = !query.isError && result?.status === "forecast" ? result : undefined;
	const stale = !query.isError && result?.status === "stale";
	const dates = [...new Set(request.pieces.map((piece) => piece.delivery).filter(Boolean))].sort();
	return (
		<section className="promise-preview" aria-label="Delivery forecast">
			<h2 ref={heading} tabIndex={-1}>Delivery forecast</h2>
			{query.isFetching ? (
				<p role="status">Checking planned work…</p>
			) : projection ? (
				<>
					<div aria-live="polite">
						{projection.weeklyCapacity === null && <p>Weekly capacity is unset.</p>}
						<ul className="forecast-weeks">
							{projection.weeks.map(({ week, current, projected }) => {
								const capacity = projection.weeklyCapacity;
								const room = capacity === null ? null : capacity - projected;
								return (
									<li key={week}>
										<strong>Week of {formatDay(week)}</strong>
										<p>{current} booked · {projected} projected{capacity === null ? "" : " · Capacity " + capacity}</p>
										{room !== null && (
											<p className={room < 0 ? "body-warning" : undefined}>
												{room < 0 ? Math.abs(room) + " over capacity" : room === 0 ? "At capacity" : room + (room === 1 ? " piece remaining" : " pieces remaining")}
											</p>
										)}
									</li>
								);
							})}
						</ul>
					</div>
					<ul className="forecast-dates">
						{dates.map((day) => {
							const target = shiftDay(day, -projection.deliveryBufferDays);
							return (
								<li key={day}>
									<strong>Promised {formatDay(day)}</strong> · Finish by {formatDay(target)}
									{target < projection.today && (
										<p className="body-warning">
											{day < projection.today ? "Promise is overdue." : "Inside the delivery buffer. The target finish date has passed."}
										</p>
									)}
									{target === projection.today && <p>Target finish is today.</p>}
								</li>
							);
						})}
					</ul>
				</>
			) : (
				<div role="status">
					{stale ? (
						<>
							<p>The order changed. Review the saved details and your proposed dates before confirming.</p>
							{refreshFailed && <p>Couldn’t load the saved order. Your edits are still here.</p>}
							{refreshOrder && <Button type="button" variant="outline" disabled={refreshing} onClick={async () => {
								setRefreshing(true);
								setRefreshFailed(!await refreshOrder());
								setRefreshing(false);
							}}>{refreshing ? "Loading saved order…" : "Review saved changes"}</Button>}
						</>
					) : (
						<>
							<p>Couldn’t check capacity for these dates. Your proposed dates are still here.{failureReference(result?.status === "unavailable" ? result.requestId : query.error)}</p>
							<Button type="button" variant="outline" onClick={() => {
								heading.current?.focus({ preventScroll: true });
								void query.refetch();
							}}>Retry forecast</Button>
						</>
					)}
				</div>
			)}
		</section>
	);
}
