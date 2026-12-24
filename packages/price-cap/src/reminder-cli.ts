import { findDueCap } from "./reminder.ts";

// Prints the start date of the missing cap, or nothing. The workflow opens an issue from it.
const due = findDueCap(new Date().toISOString().slice(0, 10));
if (due) console.log(due);
