/*
 * Copyright © 2026 Metreeca srl
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { BadGateway, parseItem, UnprocessableContent } from "@grafctory/http";
import { type Problem, reject } from "@grafctory/http/reject";
import { log } from "@grafctory/tape";
import { CsvError, parse } from "csv-parse";
import { pipeline, Readable } from "node:stream";
import type { Record } from "./index.js";


/**
 * The media types a CSV document is served under.
 *
 * Matches the registered `text/csv` and the unregistered `application/csv` a good many sources state instead. No
 * structured syntax suffix is registered for CSV, so no `+csv` type is recognised.
 *
 * @see {@link https://www.rfc-editor.org/rfc/rfc4180#section-4.1 RFC 4180 § 4.1 - MIME Type Registration of text/csv}
 */
const CSVType = /^(?:text|application)\/csv$/i;

/**
 * The media types of an error page.
 *
 * A source serving CSV states an HTML type only for an error page answered in place of the document. It never states
 * one for a mis-declared document, so a response served as markup is not worth parsing.
 *
 * @see {@link https://www.rfc-editor.org/rfc/rfc9110#section-8.3 RFC 9110 § 8.3 - Content-Type}
 */
const MarkupType = /^(?:text\/html|application\/xhtml\+xml)$/i;


const logger = log(import.meta.url);


////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////

/**
 * Parses a CSV document.
 *
 * Helper backing the `csv()` task, which states the parsing contract.
 */
export async function* process<R extends Record = Record>(document: string | Response, {

	lenient,

	header,

	skip,
	trim,
	flex,

	quote,
	delimiter

}: {

	readonly lenient?: boolean

	readonly header?: boolean

	readonly skip?: boolean
	readonly trim?: boolean
	readonly flex?: boolean

	readonly quote?: string
	readonly delimiter?: string

} = {}): AsyncIterable<R> {

	const source = document instanceof Response ? read(await accept(document)) : Readable.from([document]);

	// built per document, so nothing is read until the first record is pulled

	const parser = parse({

		columns: header === true,

		quote: quote || "\"",
		delimiter: delimiter || ",",

		bom: true,

		// a line carrying no content is either empty or states its delimiters alone, as a spreadsheet
		// serialises a separator row, and `skip` covers both

		skipEmptyLines: skip === true,
		skipRecordsWithEmptyValues: skip === true,

		// the parser trims unquoted fields alone, so quoted values are trimmed as they are cast, where a value left
		// blank is turned into `undefined`; a column label stays a string, as records are keyed by it

		trim: trim === true,
		cast: trim === true ? (value, { header }) => header ? value.trim() : value.trim() || undefined : undefined,

		relaxColumnCount: flex === true,

		skipRecordsWithError: lenient === true,

		onSkip: error => void logger.warn`(${error?.lines}) malformed record (${error?.message})`

	});

	// records are parsed as the source is pulled, no document buffered whole, and the chain is torn down
	// both ways: stopping early releases the source, a source failure surfaces on the parser

	pipeline(source, parser, () => {});

	// delegation keeps the pull chain intact, forwarding a downstream `return()` to the parser

	try {

		yield* parser;

	} catch ( error ) {

		// a source failure surfaces on the parser as it stands, and only the parser's own errors flag a malformed record

		throw error instanceof CsvError
			? problem("Malformed CSV Record", `(${error.lines}) malformed record (${error.message})`)
			: error;

	}


	function accept(response: Response): Promise<Response> {

		// the middleware settles the response as it would an exchange, raising the problem an unsuccessful one states

		return reject()(async () => response)(response.url);

	}

	function read(response: Response): Readable {

		const [type, parameters] = parseItem(response.headers.get("Content-Type"));
		const charset = parameters.get("charset") || "UTF-8";

		if ( type && MarkupType.test(type) ) {

			if ( lenient === true ) {

				logger.warn`unexpected <${type}> content type`;

				return Readable.from([]); // skipped as a document holding no records

			} else {

				throw problem("Unexpected Content Type", `unexpected <${type}> content type`);

			}

		} else {

			if ( type && !CSVType.test(type) ) {
				logger.warn`unexpected <${type}> content type`;
			}

			return decoded(response, charset);

		}

	}

	function decoded(response: Response, charset: string): Readable {

		const decoder = decode(charset);

		if ( decoder === undefined ) {
			logger.warn`unknown <${charset}> charset`;
		}

		if ( response.body === null ) {

			return Readable.from([]);

		} else {

			return Readable.from(text(response.body, decoder ?? new TextDecoder()));

		}

	}

	async function* text(body: ReadableStream<Uint8Array>, decoder: TextDecoder): AsyncIterable<string> {

		for await (const chunk of body) {

			yield decoder.decode(chunk, { stream: true }); // chunk by chunk, so that split multibyte sequences survive

		}

		yield decoder.decode(); // whatever the last chunk left withheld

	}

	function decode(charset: string): undefined | TextDecoder {

		try {

			return new TextDecoder(charset);

		} catch {

			return undefined;

		}

	}

	function problem(title: string, detail: string): Problem {

		// a body a response carries came through an exchange gone wrong upstream, a text was handed over as is

		return Object.freeze(document instanceof Response ? {

			status: BadGateway, title, detail, ...(document.url ? { instance: document.url } : {})

		} : {

			status: UnprocessableContent, title, detail

		});

	}

}
