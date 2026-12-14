/**
 * Presidium DB Client and Server may be freely distributed under the CFOSS license.
 */

require("rubico/global")
const DiskHashTable = require("presidium-db/DiskHashTable")
const DiskSortedHashTable = require("presidium-db/DiskSortedHashTable")
const Readable = require("presidium/Readable")
const parseString = require("./parseString")
const toString = require("./toString")

/**
 * @name databaseHandler
 *
 * @docs
 * ```specscript
 * module DiskHashTable "https://presidium.services/docs/DiskHashTable"
 * module HTTP "https://presidium.services/docs/HTTP"
 *
 * databaseHandler(HTTP.Request, HTTP.Response) -> ()
 * ```
 */
async function databaseHandler(request, response) {
  const { pathname } = new URL(`http://*${request.url}`)
  request.path = decodeURIComponent(
    pathname == "/" ? pathname
    : pathname.endsWith("/") ? pathname.slice(0, -1)
    : pathname
  )
  request.pathSegments = request.path.slice(1).split("/")
  request.pathDepth = request.pathSegments.length

  const tableName = request.pathSegments[0]
  const fname = request.pathSegments[1]

  if (fname == "register") {
    const clientName = request.headers["client-name"]
    const config = await Readable.JSON(request)
    if (clientName == "DiskHashTableClient") {
      await this.registerDiskHashTable(tableName, config)
    } else if (clientName == "DiskSortedHashTableClient") {
      await this.registerDiskSortedHashTable(tableName, config)
    } else {
      const error = new Error("Forbidden: Client-Name")
      error.code = 403
      throw error
    }
    response.writeHead(200, {
      "Content-Type": "text/plain",
    })
    response.end("OK")
    return
  }

  const ht = this.hts.get(tableName)

  await switchCase(
    fname,

    eq("clear"), async () => {
      await ht.clear()
      response.writeHead(200, {
        "Content-Type": "text/plain",
      })
      response.end("OK")
    },

    eq("set"), async () => {
      const key = request.headers["key"]
      const sortValue = parseString.call(this, unescape(request.headers["sort-value"]))
      const value = request.headers["content-type"] == "text/plain"
        ? await Readable.Text(request)
        : await Readable.Buffer(request)
      if (sortValue == "undefined") {
        await ht.set(key, value)
      } else {
        if (Array.isArray(sortValue)) {
          await ht.set(key, value, ...sortValue)
        } else {
          await ht.set(key, value, sortValue)
        }
      }
      response.writeHead(200, {
        "Content-Type": "text/plain",
      })
      response.end("OK")
    },

    eq("get"), async () => {
      const key = request.headers["key"]
      const value = await ht.get(key)
      if (value === undefined) {
        response.writeHead(499, {
          "Content-Type": "text/plain",
        })
        response.end("Resource Not Found")
      } else {
        response.writeHead(200, {
          "Content-Type": "text/plain",
        })
        response.end(value)
      }
    },

    eq("getEntry"), async () => {
      const key = request.headers["key"]
      const entry = await ht.getEntry(key)
      if (entry === undefined) {
        response.writeHead(499, {
          "Content-Type": "text/plain",
        })
        response.end("Resource Not Found")
      } else {
        response.writeHead(200, {
          "Content-Type": "application/json",
        })
        response.end(JSON.stringify(entry))
      }
    },

    eq("getBinary"), async () => {
      const key = request.headers["key"]
      const value = await ht.getBinary(key)
      response.writeHead(200, {
        "Content-Type": "application/octet-stream",
      })
      response.end(value)
    },

    eq("delete"), async () => {
      const key = request.headers["key"]
      const didDelete = await ht.delete(key)
      response.writeHead(200, {
        "Content-Type": "text/plain",
      })
      response.end(String(didDelete))
    },

    eq("count"), async () => {
      const count = ht.count()
      response.writeHead(200, {
        "Content-Type": "text/plain",
      })
      response.end(String(count))
    },

    eq("iterator"), async () => {
      const valueType = request.headers["value-type"]
      const limit = request.headers["limit"]
      const options = filter({ valueType, limit }, __)
      response.writeHead(200, {
        "Content-Type": "application/octet-stream",
        "Content-Encoding": "utf8",
      })
      const count = ht.count()
      for await (const value of ht.iterator(options)) {
        response.write(value)
        response.write(this.delimiter)
      }
      response.end()
    },

    eq("entriesIterator"), async () => {
      const valueType = request.headers["value-type"]
      const limit = request.headers["limit"]
      const options = filter({ valueType, limit }, __)
      response.writeHead(200, {
        "Content-Type": "application/octet-stream",
        "Content-Encoding": "utf8",
      })
      const count = ht.count()
      for await (const [key, value] of ht.entriesIterator(options)) {
        response.write(key)
        response.write(this.delimiter)
        response.write(value)
        response.write(this.delimiter)
      }
      response.end()
    },

    eq("forwardIterator"), async () => {
      const valueType = request.headers["value-type"]
      const exclusiveStartKey = request.headers["exclusive-start-key"]
      const startingSortValue = request.headers["starting-sort-value"]
      const endingSortValue = request.headers["ending-sort-value"]
      const limit = request.headers["limit"]
      const options = pipe({
        valueType,
        exclusiveStartKey,
        startingSortValue,
        endingSortValue,
        limit,
      }, filter(__), map(unescape), map.call(parseString, this))

      response.writeHead(200, {
        "Sort-Value-Type": pipe(ht.sortValueType, toString, escape),
        "Content-Type": "application/octet-stream",
        "Content-Encoding": "utf8",
      })
      const count = ht.count()
      for await (const value of ht.forwardIterator(options)) {
        response.write(value)
        response.write(this.delimiter)
      }
      response.end()
    },

    eq("reverseIterator"), async () => {
      const valueType = request.headers["value-type"]
      const exclusiveStartKey = request.headers["exclusive-start-key"]
      const startingSortValue = request.headers["starting-sort-value"]
      const endingSortValue = request.headers["ending-sort-value"]
      const limit = request.headers["limit"]
      const options = pipe({
        valueType,
        exclusiveStartKey,
        startingSortValue,
        endingSortValue,
        limit,
      }, filter(__), map(unescape), map.call(parseString, this))

      response.writeHead(200, {
        "Sort-Value-Type": pipe(ht.sortValueType, toString, escape),
        "Content-Type": "application/octet-stream",
        "Content-Encoding": "utf8",
      })
      const count = ht.count()
      for await (const value of ht.reverseIterator(options)) {
        response.write(value)
        response.write(this.delimiter)
      }
      response.end()
    },

    eq("forwardEntriesIterator"), async () => {
      const valueType = request.headers["value-type"]
      const exclusiveStartKey = request.headers["exclusive-start-key"]
      const startingSortValue = request.headers["starting-sort-value"]
      const endingSortValue = request.headers["ending-sort-value"]
      const limit = request.headers["limit"]
      const options = pipe({
        valueType,
        exclusiveStartKey,
        startingSortValue,
        endingSortValue,
        limit,
      }, filter(__), map(unescape), map.call(parseString, this))

      response.writeHead(200, {
        "Sort-Value-Type": pipe(ht.sortValueType, toString, escape),
        "Content-Type": "application/octet-stream",
        "Content-Encoding": "utf8",
      })
      const count = ht.count()
      for await (const [key, value, ...sortValue] of ht.forwardEntriesIterator(options)) {
        response.write(key)
        response.write(this.delimiter)
        response.write(value)
        response.write(this.delimiter)
        for (const value of sortValue) {
          response.write(String(value))
          response.write(this.delimiter)
        }
      }
      response.end()
    },

    eq("reverseEntriesIterator"), async () => {
      const valueType = request.headers["value-type"]
      const exclusiveStartKey = request.headers["exclusive-start-key"]
      const startingSortValue = request.headers["starting-sort-value"]
      const endingSortValue = request.headers["ending-sort-value"]
      const limit = request.headers["limit"]
      const options = pipe({
        valueType,
        exclusiveStartKey,
        startingSortValue,
        endingSortValue,
        limit,
      }, filter(__), map(unescape), map.call(parseString, this))

      response.writeHead(200, {
        "Sort-Value-Type": pipe(ht.sortValueType, toString, escape),
        "Content-Type": "application/octet-stream",
        "Content-Encoding": "utf8",
      })
      const count = ht.count()
      for await (const [key, value, ...sortValue] of ht.reverseEntriesIterator(options)) {
        response.write(key)
        response.write(this.delimiter)
        response.write(value)
        response.write(this.delimiter)
        for (const value of sortValue) {
          response.write(String(value))
          response.write(this.delimiter)
        }
      }
      response.end()
    },

    async () => {
      const error = new Error("Forbidden: Hash Table Method")
      error.code = 403
      throw error
    },
  )

}

module.exports = databaseHandler
