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

import type { Object, Value } from "@grafctory/core";
import { BadGateway, parseItem, UnprocessableContent } from "@grafctory/http";
import { type Problem, reject } from "@grafctory/http/reject";
import { log, report } from "@grafctory/tape";


/**
 * The media types a JSON document is served under.
 *
 * Matches any type whose subtype is `json` or carries the `+json` structured syntax suffix, so that JSON-based
 * formats, `application/ld+json` and `application/problem+json` among them, are recognised alongside plain
 * `application/json`.
 *
 * @see {@link https://www.rfc-editor.org/rfc/rfc6838#section-4.2.8 RFC 6838 § 4.2.8 - Structured Syntax Suffixes}
 */
const JSONType = /^[-\w.]+\/(?:[-\w.]+\+)?json$/i;

/**
 * The charsets a JSON document is encoded in.
 *
 * Matches the labels of UTF-8, the only encoding allowed for JSON exchanged between systems.
 *
 * @see {@link https://www.rfc-editor.org/rfc/rfc8259#section-8.1 RFC 8259 § 8.1 - Character Encoding}
 */
const UTF8Charset = /^utf-?8$/i;

/**
 * The media types of an error page.
 *
 * A source serving JSON states an HTML type only for an error page answered in place of the document. It never states
 * one for a mis-declared document, so a response served as markup is not worth parsing.
 *
 * @see {@link https://www.rfc-editor.org/rfc/rfc9110#section-8.3 RFC 9110 § 8.3 - Content-Type}
 */
const MarkupType = /^(?:text\/html|application\/xhtml\+xml)$/i;


const logger = log(import.meta.url);


////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////

/**
 * Parses a JSON document.
 *
 * Helper backing the `json()` task, which states the parsing contract.
 */
export async function process<V extends Value = Object>(document: string | Response, {

	lenient

}: {

	readonly lenient?: boolean

} = {}): Promise<undefined | V> {

	const text = (document instanceof Response ? await read(await accept(document)) : document).trim();

	return text ? parse(text) : undefined; // a document holding nothing but whitespace holds no value


	function accept(response: Response): Promise<Response> {

		// the middleware settles the response as it would an exchange, raising the problem an unsuccessful one states

		return reject()(async () => response)(response.url);

	}

	async function read(response: Response): Promise<string> {

		const [type, parameters] = parseItem(response.headers.get("Content-Type"));
		const charset = parameters.get("charset") ?? "";

		if ( type && MarkupType.test(type) ) {

			if ( lenient === true ) {

				logger.warn`unexpected <${type}> content type`;

				return ""; // skipped as a document holding no value

			} else {

				throw problem("Unexpected Content Type", `unexpected <${type}> content type`);

			}

		} else {

			if ( type && !JSONType.test(type) ) {
				logger.warn`unexpected <${type}> content type`;
			}

			if ( charset && !UTF8Charset.test(charset) ) {
				logger.warn`unsupported <${charset}> charset`;
			}

			return response.text();

		}

	}

	function parse(text: string): undefined | V {

		try {

			return JSON.parse(text);

		} catch ( error ) {

			if ( lenient === true ) {

				logger.warn`malformed JSON document (${report(error)})`;

				return undefined;

			} else {

				throw problem("Malformed JSON Document", `malformed JSON document (${report(error)})`);

			}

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
