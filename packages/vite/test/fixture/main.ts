import { cn as cx } from "cn";
import { twMerge } from "tailwind-merge";

import "./styles.css";

const cn = (...parts: string[]) => parts.join(" ");

document.body.className = cn("flex p-4 custom text-sm");
document.body.dataset.single = cn("underline");
document.body.dataset.twMerge = twMerge("text-sm", "text-lg");
document.body.dataset.cn = cx("grid p-4", { "p-2": true });
