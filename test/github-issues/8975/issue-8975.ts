import { expect } from "chai"
import { exec } from "child_process"
import { readFileSync, writeFileSync } from "fs"
import { dirname } from "path"
import { rimraf } from "rimraf"
import { InitCommand } from "../../../src/commands/InitCommand"

describe("cli init command", () => {
    const cliPath = `${dirname(dirname(dirname(__dirname)))}/src/cli.js`
    const databaseOptions = [
        "mysql",
        "mariadb",
        "postgres",
        "cockroachdb",
        "sqlite",
        "better-sqlite3",
        // "oracle", // as always oracle have issues: dependency installation doesn't work on mac m1 due to missing oracle binaries for m1
        "mssql",
        "mongodb",
    ]
    const testProjectName = Date.now() + "TestProject"
    const builtSrcDirectory = "build/compiled/src"

    before(async () => {
        const chmodPromise = new Promise<void>((resolve) => {
            exec(`chmod 755 ${cliPath}`, (error, stdout, stderr) => {
                expect(error).to.not.exist
                expect(stderr).to.be.empty

                resolve()
            })
        })

        const copyPromise = new Promise<void>(async (resolve) => {
            // load package.json from the root of the project
            const packageJson = JSON.parse(
                readFileSync("./package.json", "utf8"),
            )
            packageJson.version = `0.0.0` // install no version but
            packageJson.installFrom = `file:../${builtSrcDirectory}` // use the built src directory
            // write the modified package.json to the build directory
            writeFileSync(
                `./${builtSrcDirectory}/package.json`,
                JSON.stringify(packageJson, null, 4),
            )
            resolve()
        })

        await Promise.all([chmodPromise, copyPromise])
    })

    after(async () => {
        await rimraf(`./${builtSrcDirectory}/package.json`)
    })

    afterEach(async () => {
        await rimraf(`./${testProjectName}`)
    })

    it("should use the versioned fork tarball and compatible driver requirements for released projects", () => {
        const builtPackage = require("../../../src/package.json")
        const rootPackage = JSON.parse(readFileSync("./package.json", "utf8"))
        const { version, installFrom } = builtPackage
        const drivers = {
            mysql: "mysql",
            mariadb: "mysql",
            postgres: "pg",
            cockroachdb: "pg",
            sqlite: "sqlite3",
            "better-sqlite3": "better-sqlite3",
            oracle: "oracledb",
            mssql: "mssql",
            mongodb: "mongodb",
            spanner: "@google-cloud/spanner",
        }
        try {
            builtPackage.version = rootPackage.version
            builtPackage.installFrom = rootPackage.installFrom
            const releaseVersion = rootPackage.version.replace("+", "-")
            for (const [database, driver] of Object.entries(drivers)) {
                const generatedPackage = JSON.parse(
                    (InitCommand as any).appendPackageJson(
                        "{}",
                        database,
                        false,
                        false,
                    ),
                )
                expect(generatedPackage.dependencies.typeorm).to.equal(
                    `https://github.com/tryFragile/typeorm/releases/download/v${releaseVersion}/typeorm-${releaseVersion}.tgz`,
                )
                expect(generatedPackage.dependencies[driver]).to.equal(
                    rootPackage.peerDependencies[driver] || "^2.14.1",
                )
                expect(
                    generatedPackage.dependencies["reflect-metadata"],
                ).to.equal(rootPackage.peerDependencies["reflect-metadata"])
                expect(generatedPackage.engines.node).to.equal(
                    database === "mssql"
                        ? ">=22.12.0"
                        : rootPackage.engines.node,
                )
                expect(generatedPackage.devDependencies.typescript).to.equal(
                    "^5.3.3",
                )
                expect(
                    generatedPackage.devDependencies["@types/node"],
                ).to.equal(database === "mssql" ? "^22.0.0" : "^20.19.0")
            }
        } finally {
            builtPackage.version = version
            builtPackage.installFrom = installFrom
        }
    })

    for (const databaseOption of databaseOptions) {
        it(`should work with ${databaseOption} option`, (done) => {
            exec(
                `${cliPath} init --name ${testProjectName} --database ${databaseOption}`,
                (error, stdout, stderr) => {
                    if (error) console.log(error)
                    expect(error).to.not.exist
                    expect(stderr).to.be.empty

                    if (databaseOption === "mssql") {
                        const generatedPackage = JSON.parse(
                            readFileSync(
                                `${testProjectName}/package.json`,
                                "utf8",
                            ),
                        )
                        const typeormPackage = JSON.parse(
                            readFileSync("./package.json", "utf8"),
                        )
                        expect(generatedPackage.dependencies.mssql).to.equal(
                            typeormPackage.peerDependencies.mssql,
                        )
                        expect(generatedPackage.engines.node).to.equal(
                            ">=22.12.0",
                        )

                        expect(
                            generatedPackage.devDependencies.typescript,
                        ).to.equal("^5.3.3")
                        expect(
                            generatedPackage.devDependencies["@types/node"],
                        ).to.equal("^22.0.0")
                    }

                    done()
                },
            )
        }).timeout(120000)
    }
})
