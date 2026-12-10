import { mount } from "svelte";
import Widget from "./views/widget/Widget.svelte";

mount(Widget, { target: document.getElementById("widget-app")! });
