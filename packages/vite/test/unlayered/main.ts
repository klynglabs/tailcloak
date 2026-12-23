import "./styles.css";
import source from "./styles.css?raw";

Object.assign(document.body, { className: "flex p-4", title: source });
