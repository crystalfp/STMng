/**
 * Color legend for distances in find similar structures
 *
 * @packageDocumentation
 *
 * @author Mario Valle "mvalle at ikmail.com"
 * @since 2026-12-04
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
/**
 * Colormap legend type
 * @notExported
 */
interface ColorLegend {
    /** Legend entry color */
    color: string;
    /** Range of the entry */
    range: string;
    /** Meaning of the entry */
    label: string;
}
/**
 * Colormap legend
 */
export const colorLegend: ColorLegend[] = [
    {color: "#FF1700", range: "over 0.15",   label: "questionable relatives"},
    {color: "#FFC200", range: "0.12 – 0.15", label: "distant relatives"},
    {color: "#BCDF09", range: "0.04 – 0.12", label: "related structures"},
    {color: "#00FF00", range: "up to 0.04",  label: "identical structures"},
];

/**
 * Assign color for the distance range
 *
 *	 #FF1700		over 0.15  - questionable relatives
 *	 #FFC200		0.12-0.15  - distant relatives
 *	 #D5FF00		0.04-0.12  - related structures (was original color not contrasting on light theme)
 *	 #00FF00		up to 0.04 - identical structures
 *
 * @param distance - Distance between structures
 * @returns Color based on (black if distance is less than zero)
 */
export const getBand = (distance: number): string => {

	if(distance < 0) return "#000000";
	if(distance <= 0.04) return "#00FF00";
    if(distance <= 0.12) return "#BCDF09";
	return distance <= 0.15 ? "#FFC200" : "#FF0000";
};
