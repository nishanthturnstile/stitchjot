import { expect, test } from "vitest";
import {
	blank,
	confirmReply,
	bookingDateErrors,
	weeksFrom,
	formatDay,
	missing,
	requestSchema,
	title,
} from "./model";
const command = crypto.randomUUID();
const draft = { op: "draft", id: null, command, version: 0, details: blank };
const details = {
	...blank,
	job: "Churidar" as const,
	contact: crypto.randomUUID(),
	wearer: crypto.randomUUID(),
	booking: "2026-12-25",
	delivery: "2027-01-03",
};
const book = { ...draft, op: "book", details };
const valid = (input: unknown) => requestSchema.safeParse(input).success;

test("a malformed or mismatched acknowledgement does not confirm an order", () => {
	const saved = {
		status: "saved",
		id: crypto.randomUUID(),
		version: 1,
		op: "book",
	};
	const intent = requestSchema.parse(book);
	if (intent.op !== "book") throw Error("Expected booking");
	expect(confirmReply(saved, false, intent)).toEqual(saved);
	expect(() => confirmReply({ status: "saved" }, false, intent)).toThrow();
	expect(() =>
		confirmReply({ ...saved, op: "draft" }, false, intent),
	).toThrow();
	expect(() => confirmReply({ ...saved, version: 2 }, false, intent)).toThrow();
	expect(() =>
		confirmReply(saved, false, { ...intent, id: crypto.randomUUID() }),
	).toThrow();
	expect(() => confirmReply(saved, true)).toThrow();
});

test("date warnings remain actionable without preventing a partial draft", () => {
	const proposed = { ...details, delivery: "2026-12-24", trial: "2027-01-04" };
	expect(bookingDateErrors(proposed)).toEqual({
		delivery: "Delivery can’t be before booking.",
		trial: "Choose a trial between booking and delivery.",
	});
	expect(valid({ ...draft, details: proposed })).toBe(true);
	expect(valid({ ...book, details: proposed })).toBe(false);
});
test("B01 draft never needs the commitment fields, booking needs all five", () => {
	expect(valid(draft)).toBe(true);
	for (const key of ["contact", "wearer", "job", "booking", "delivery"]) {
		const partial = {
			...details,
			[key]: "",
			...(key === "contact" ? { wearer: "" } : {}),
		};
		expect(valid({ ...draft, details: partial })).toBe(true);
		expect(valid({ ...book, details: partial })).toBe(false);
	}
	expect(valid(book)).toBe(true);
	expect(missing(details)).toEqual(["measurements"]);
	expect(title(details)).toBe("Churidar");
	expect(missing({ ...details, job: "Saree fall" })).toEqual([]);
	expect(
		valid({
			...book,
			details: { ...details, job: "Other service", custom: "  " },
		}),
	).toBe(false);
	expect(
		valid({
			...book,
			details: { ...details, job: "Other garment", custom: "Skirt" },
		}),
	).toBe(true);
});
test("B01 shop calendar dates allow same-day work and span the year", () => {
	for (const trial of ["", details.booking, details.delivery, "2027-01-01"])
		expect(valid({ ...book, details: { ...details, trial } })).toBe(true);
	expect(
		valid({ ...book, details: { ...details, delivery: details.booking } }),
	).toBe(true);
	expect(formatDay(details.delivery)).toMatch(/3 Jan 2027/);
	for (const d of [
		{ trial: "2027-01-04" },
		{ trial: "2026-12-24" },
		{ delivery: "2026-12-24" },
		{ booking: "0000-12-01" },
		{ delivery: "2027-02-29" },
		{ job: "Unsupported" },
		{ notes: "x".repeat(1001) },
		{ fit: "a\0b" },
	])
		expect(valid({ ...book, details: { ...details, ...d } })).toBe(false);
});
test("B01 no forged states, blank hold, wrong versions or extra identity", () => {
	const hold = {
		op: "hold",
		id: crypto.randomUUID(),
		command,
		version: 1,
		reason: " Missing cloth ",
	};
	expect(requestSchema.parse(hold)).toMatchObject({ reason: "Missing cloth" });
	for (const input of [
		{ ...hold, reason: "  " },
		{ ...hold, version: 0 },
		{ ...hold, reason: "x".repeat(501) },
		{ ...hold, op: "resume" },
		{ ...book, version: 1 },
		{ ...draft, op: "update" },
		{ ...book, workspace: command },
		{ ...book, details: { ...details, booked: true } },
	])
		expect(valid(input)).toBe(false);
});
test("B09 delivery shortcuts use calendar days across year and leap boundaries", () => {
	expect(weeksFrom("2026-12-25", 1)).toBe("2027-01-01");
	expect(weeksFrom("2028-02-15", 2)).toBe("2028-02-29");
	const list = { op: "list", filter: "All", page: 0 };
	expect(requestSchema.parse({ ...list, term: "  Priya  " })).toMatchObject({
		term: "Priya",
	});
	expect(valid({ ...list, term: "x".repeat(101) })).toBe(false);
});
