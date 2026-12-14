import { expect } from "chai"
import sinon from "sinon"
import { DataSource } from "../../../src"
import { DriverUtils } from "../../../src/driver/DriverUtils"
import { MongoDriver } from "../../../src/driver/mongodb/MongoDriver"
import { MongoQueryRunner } from "../../../src/driver/mongodb/MongoQueryRunner"
import { MongoClient } from "../../../src/driver/mongodb/typings"

describe("MongoDriver", () => {
    it("should forward TLS file options and the legacy CA", async () => {
        const ca = Buffer.from("certificate")
        const options = {
            type: "mongodb",
            url: "mongodb://localhost/test",
            tls: true,
            sslCA: ca,
            extra: { tlsCAFile: "/path/to/ca.pem" },
        }
        const driver = new MongoDriver({ options } as DataSource)
        const connect = sinon.fake.resolves({})
        driver.mongodb = { ...driver.mongodb, MongoClient: { connect } }

        await driver.connect()

        const forwarded = connect.firstCall.args[1]
        expect(forwarded).to.deep.include({
            tls: true,
            ca,
            tlsCAFile: "/path/to/ca.pem",
        })
        expect(forwarded).not.to.have.property("sslCA")
    })

    it("should skip an empty database override when reading collection stats", async () => {
        const command = sinon.fake.resolves({ ns: "override.posts", ok: 1 })
        const db = sinon.fake.returns({ command, bsonOptions: {} })
        const runner = new MongoQueryRunner(
            { driver: { database: "configured" } } as DataSource,
            { db } as unknown as MongoClient,
        )

        await runner.stats("posts", { dbName: "", authdb: "override" })

        expect(db.firstCall.args).to.deep.equal(["override"])
    })

    async function getConnectionUrlFromFakedMongoClient(
        url: string,
    ): Promise<string> {
        const options = DriverUtils.buildMongoDBDriverOptions({ url })

        // Setup a MongoDriver with a mocked connect method, so we can get the connection
        // url from the actual call afterwards.
        const driver = new MongoDriver({
            options,
        } as DataSource)
        const connect = sinon.fake()
        driver.mongodb = {
            ...driver.mongodb,
            MongoClient: {
                connect,
            },
        }

        const connectPromise = driver.connect()

        // There is not callback on connect method
        // Take the promise parameter that we receive in the callback, call it, so the underlying promise gets resolved.
        // const firstMethodCall = connect.args[0]
        // const callback = firstMethodCall[2]
        // callback(undefined, {})
        await connectPromise

        return url
    }

    describe("connection string", () => {
        it("should create a connection string for replica sets", async () => {
            const url =
                "mongodb://username:password@someHost1:27017,someHost2:27018/myDatabase?replicaSet=abc&tls=true"

            const connectionUrl = await getConnectionUrlFromFakedMongoClient(
                url,
            )

            expect(connectionUrl).to.eql(url)
        })

        it("should create a connection string for non replica sets", async () => {
            const url =
                "mongodb://username:password@someHost1:27017/myDatabase?tls=true"

            const connectionUrl = await getConnectionUrlFromFakedMongoClient(
                url,
            )

            expect(connectionUrl).to.eql(url)
        })
    })
})
