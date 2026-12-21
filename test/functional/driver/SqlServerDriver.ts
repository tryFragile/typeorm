import { expect } from "chai"
import sinon from "sinon"
import { DataSource } from "../../../src"
import { SqlServerDriver } from "../../../src/driver/sqlserver/SqlServerDriver"
import { PlatformTools } from "../../../src/platform/PlatformTools"

describe("SqlServerDriver", () => {
    before(function () {
        if (Number(process.versions.node.split(".")[0]) < 22) this.skip()
    })

    for (const useExtra of [false, true]) {
        it(`isolates named replica options from the primary (${
            useExtra ? "extra" : "options"
        })`, async () => {
            const sharedOptions = { useUTC: true, encrypt: true }
            const mssql = PlatformTools.load("mssql")
            // Construct real mssql pools but avoid opening network connections.
            const connect = sinon.stub(
                mssql.ConnectionPool.prototype,
                "connect",
            )
            connect.callsFake(function (this: any, callback: any) {
                setImmediate(() => callback(null))
                return this
            })

            try {
                const dataSource = new DataSource({
                    type: "mssql",
                    database: "test",
                    ...(useExtra
                        ? { extra: { options: sharedOptions } }
                        : { options: sharedOptions }),
                    replication: {
                        master: {
                            host: "primary",
                            port: 1400,
                            database: "test",
                        },
                        slaves: [{ host: "replica\\READ", database: "test" }],
                    },
                })
                const driver = dataSource.driver as SqlServerDriver
                driver.searchSchema = "dbo"
                await driver.connect()

                expect(driver.slaves[0].config.server).to.equal("replica")
                expect(driver.slaves[0].config.options.instanceName).to.equal(
                    "READ",
                )
                expect(driver.master.config.server).to.equal("primary")
                expect(driver.master.config.port).to.equal(1400)
                expect(driver.master.config.options.instanceName).to.be
                    .undefined
                expect(sharedOptions).to.deep.equal({
                    useUTC: true,
                    encrypt: true,
                })
            } finally {
                connect.restore()
            }
        })
    }
})
