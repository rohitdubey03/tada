import { linkedin } from "./linkedin.js";
import { boards } from "./boards.js";
import { workable } from "./workable.js";
import { remoterocketship } from "./remoterocketship.js";
import { FEEDS } from "./feeds.js";

export const SOURCES = { boards, ...FEEDS, workable, remoterocketship, linkedin };
