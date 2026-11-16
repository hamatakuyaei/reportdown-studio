import * as SVG from "@svgdotjs/svg.js"
import {
	MainController,
	CanvasController,
	SelectionController,
	EnvironmentVariableController,
	SaveController,
	currentSaveVersion,
	defaultStroke,
	defaultFill,
	SaveFileFormat,
} from "./internal"

export interface CircuitBridge {
	whenReady: () => Promise<void>
	getJson: () => string
	loadJson: (jsonText: string) => void
	newCircuit: () => void
	exportSvg: () => string
	onSaveRequest?: () => void
}

function clearCanvas() {
	SelectionController.instance.selectAll()
	SelectionController.instance.removeSelection()
}

function getJson(): string {
	const components = MainController.instance.circuitComponents.map((component) => component.toJson())
	const tikzSettings = EnvironmentVariableController.instance.toJson()
	const data: SaveFileFormat = {
		version: currentSaveVersion,
		tikzSettings,
		components,
	}
	return JSON.stringify(data, null, 2)
}

function loadJson(jsonText: string) {
	clearCanvas()
	const trimmed = jsonText?.trim()
	if (!trimmed) return
	const parsed = JSON.parse(trimmed)
	const removeCheck = document.getElementById("loadCheckRemove") as HTMLInputElement | null
	const prevChecked = removeCheck ? removeCheck.checked : false
	if (removeCheck) removeCheck.checked = false
	try {
		SaveController.instance.loadFromJSON(parsed, false)
	} finally {
		if (removeCheck) removeCheck.checked = prevChecked
	}
	SelectionController.instance.deactivateSelection()
	SelectionController.instance.activateSelection()
	if (MainController.instance.circuitComponents.length > 0) {
		CanvasController.instance.fitView()
	}
}

function exportSvg(): string {
	SelectionController.instance.selectAll()
	SelectionController.instance.deactivateSelection()

	const colorTheme = MainController.instance.darkMode
	MainController.instance.darkMode = false
	MainController.instance.updateTheme()

	try {
		const svgObj = new SVG.Svg()
		svgObj.attr("xmlns", "http://www.w3.org/2000/svg")
		svgObj.node.style.fontSize = "10pt"
		svgObj.node.style.overflow = "visible"

		const defsMap: Map<string, SVG.Element> = new Map()
		const components: SVG.Element[] = []
		for (const instance of MainController.instance.circuitComponents) {
			components.push(instance.toSVG(defsMap))
		}

		if (defsMap.size > 0) {
			const defs = new SVG.Defs()
			for (const [, element] of defsMap) {
				defs.add(element)
			}
			svgObj.add(defs)
		}

		for (const component of components) {
			svgObj.add(component)
		}

		for (const removeElement of svgObj.find(
			':is([fill-opacity="0"],[fill="none"],[fill="transparent"]):is([stroke-opacity="0"],[stroke="none"],[stroke-width="0"],[stroke="transparent"])'
		)) {
			removeElement.remove()
		}
		for (const removeClass of svgObj.find(".draggable")) {
			removeClass.removeClass("draggable")
		}

		// Temporarily attach to DOM so getBBox() computes accurate bounds.
		const host = document.createElement("div")
		host.style.position = "fixed"
		host.style.left = "-99999px"
		host.style.top = "-99999px"
		host.style.visibility = "hidden"
		host.appendChild(svgObj.node)
		document.body.appendChild(host)

		let svgString = ""
		try {
			const bbox = svgObj.bbox()
			if (bbox && bbox.width > 0 && bbox.height > 0) {
				bbox.x -= 2
				bbox.y -= 2
				bbox.width += 4
				bbox.height += 4
				svgObj.viewbox(bbox)
				svgObj.attr("width", `${bbox.width}`)
				svgObj.attr("height", `${bbox.height}`)
			} else {
				svgObj.viewbox(0, 0, 200, 120)
				svgObj.attr("width", "200")
				svgObj.attr("height", "120")
			}
			svgString = host.innerHTML
				.replaceAll(defaultStroke, "#000")
				.replaceAll(defaultFill, "#fff")
				.replaceAll("<br>", "<br/>")
		} finally {
			host.remove()
		}
		return svgString
	} finally {
		SelectionController.instance.activateSelection()
		MainController.instance.darkMode = colorTheme
		MainController.instance.updateTheme()
	}
}

const bridge: CircuitBridge = {
	whenReady: () => MainController.instance.initPromise,
	getJson,
	loadJson,
	newCircuit: clearCanvas,
	exportSvg,
}

;(window as unknown as { circuitBridge: CircuitBridge }).circuitBridge = bridge

window.addEventListener("DOMContentLoaded", () => {
	const saveBtn = document.getElementById("saveButton")
	saveBtn?.addEventListener(
		"click",
		(event) => {
			if (bridge.onSaveRequest) {
				event.preventDefault()
				event.stopImmediatePropagation()
				bridge.onSaveRequest()
			}
		},
		true
	)
})
