/**
 * @component
 * Show the structure of the loaded project and makes possible to edit it.
 *
 * @author Mario Valle "mvalle at ikmail.com"
 * @since 2026-12-29
 *
 * Copyright 2026 Mario Valle
 *
 * This file is part of STMng.
 *
 * STMng is free software: you can redistribute it and/or modify
 * it under the terms of the version 3 of the GNU General Public License
 * as published by the Free Software Foundation.
 *
 * STMng is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with STMng. If not, see https://gnu.org/licenses/ .
 */
import type {Ref} from "vue";
import {graphlib, layout} from "@dagrejs/dagre";
import type {GraphNode, GraphEdge} from "@/types/Graph";

export class GraphLayout {

	private readonly nodeMap = new Map<string, GraphNode>();
	private readonly coordinates = new Map<string, [x: number, y: number]>();

	dagreLayout(nodes: Ref<GraphNode[]>, edges: Ref<GraphEdge[]>): void {

		this.nodeMap.clear();

		// Create the graph
		const g = new graphlib.Graph({directed: true});
		g.setGraph({
			rankdir: "LR",
			ranksep: 110,
			marginx: 10,
			marginy: 10,
			align: "UL"
		}).setDefaultEdgeLabel(() => ({}));

		for(const node of nodes.value) {
			g.setNode(node.id, {label: node.label, width: node.size!.w, height: node.size!.h});
			this.nodeMap.set(node.id, node);
		}

		for(const edge of edges.value) {
			g.setEdge(edge.fromId, edge.toId);
		}

		layout(g);

		for(const id of g.nodes()) {
			// console.log("Node " + id + ": " + JSON.stringify(g.node(id)));
			const node = this.nodeMap.get(id)!;
			const {x, y} = g.node(id) as {x: number; y: number};
			const {w, h} = node.size!;

			node.position.x = x-w/2;
			node.position.y = y-h/2;
		}

		// for(const edge of g.edges()) {
		//     console.log("Edge " + edge.v + " -> " + edge.w + ": " + JSON.stringify(g.edge(edge)));
		// }
	}

	saveCurrentLayout(nodes: Ref<GraphNode[]>): void {

		this.coordinates.clear();
		for(const node of nodes.value) {
			this.coordinates.set(node.id, [node.position.x, node.position.y]);
		}
	}

	applySavedLayout(nodes: Ref<GraphNode[]>): void {

 		for(const node of nodes.value) {
			const xy = this.coordinates.get(node.id);
			node.position.x = xy ? xy[0] : 0;
			node.position.y = xy ? xy[1] : 0;
		}
	}
}
