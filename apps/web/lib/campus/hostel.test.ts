import { expect, it } from "vitest";
import { checkComplaint, roomNumbers } from "./hostel";

it("rooms are numbered by floor, and bad set-ups are refused", () => {
  expect(roomNumbers({ floors: 2, perFloor: 3 })).toEqual({ ok: true, rooms: ["101", "102", "103", "201", "202", "203"] });
  expect(roomNumbers({ floors: 2, perFloor: 2, groundFloor: true })).toEqual({ ok: true, rooms: ["001", "002", "101", "102"] });
  expect(roomNumbers({ floors: 4, perFloor: 12 })).toMatchObject({ ok: true });
  expect(roomNumbers({ floors: 0, perFloor: 5 })).toMatchObject({ ok: false });
  expect(roomNumbers({ floors: 3, perFloor: 100 })).toMatchObject({ ok: false });
  expect(roomNumbers({ floors: 12, perFloor: 60 })).toMatchObject({ ok: false, error: expect.stringContaining("smaller batches") });
  expect(roomNumbers({ floors: 1.5, perFloor: 5 })).toMatchObject({ ok: false });
});
it("a complaint needs a known category and a real description", () => {
  expect(checkComplaint("mess", "  The   dal was cold  ")).toEqual({ ok: true, category: "mess", body: "The dal was cold" });
  expect(checkComplaint("noise", "Loud music at night")).toMatchObject({ ok: false });
  expect(checkComplaint("room", "hi")).toMatchObject({ ok: false });
  expect(checkComplaint("room", "x".repeat(501))).toMatchObject({ ok: false });
});
