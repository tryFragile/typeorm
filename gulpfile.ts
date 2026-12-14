import fs from "fs";
import gulp from "gulp";
import { finished } from "node:stream/promises";
import del from "del";
import shell from "gulp-shell";
import replace from "gulp-replace";
import rename from "gulp-rename";
import sourcemaps from "gulp-sourcemaps";
import ts from "gulp-typescript";

// -------------------------------------------------------------------------
// General tasks
// -------------------------------------------------------------------------

/**
 * Cleans build folder.
 */
export async function clean() {
    return del(["./build/**"]);
}

/**
 * Runs typescript files compilation.
 */
export function compile() {
    return gulp.src("package.json", { read: false })
        .pipe(shell(["npm run compile"]));
}

// -------------------------------------------------------------------------
// Build and packaging for browser
// -------------------------------------------------------------------------

/**
 * Copies all source files into destination folder in a correct structure.
 */
export function browserCopySources() {
    return gulp.src([
        "./src/**/*.ts",
        "!./src/commands/*.ts",
        "!./src/cli.ts",
        "!./src/typeorm.ts",
        "!./src/typeorm-model-shim.ts"
    ])
    .pipe(gulp.dest("./build/browser/src"));
}

/**
 * Copies templates for compilation
 */
export function browserCopyTemplates() {
    return gulp.src("./src/platform/*.template")
        .pipe(rename((p) => { p.extname = '.ts'; }))
        .pipe(gulp.dest("./build/browser/src/platform"));
}

// Drain the outgoing files while waiting for both vinyl-fs writers to finish.
function waitForOutput(output: NodeJS.ReadWriteStream) {
    const completion = finished(output);
    output.resume();
    return completion;
}

export function browserCompile() {
    const tsProject = ts.createProject("tsconfig.json", {
        module: "es2020",
        lib: ["es2021", "dom"],
        typescript: require("typescript")
    });
    const tsResult = gulp.src([
        "./build/browser/src/**/*.ts",
        "./node_modules/reflect-metadata/**/*.d.ts"
    ])
        .pipe(sourcemaps.init())
        .pipe(tsProject());

    return Promise.all([
        waitForOutput(tsResult.dts.pipe(gulp.dest("./build/package/browser"))),
        waitForOutput(tsResult.js
            .pipe(sourcemaps.write(".", { sourceRoot: "", includeContent: true }))
            .pipe(gulp.dest("./build/package/browser")))
    ]);
}

export async function browserClearPackageDirectory() {
    return del([
        "./build/browser/**"
    ]);
}

// -------------------------------------------------------------------------
// Main Packaging and Publishing tasks
// -------------------------------------------------------------------------

/**
 * Publishes a package to npm from ./build/package directory.
 */
export function packagePublish() {
    return gulp.src("package.json", { read: false })
        .pipe(shell([
            "cd ./build/package && npm publish"
        ]));
}

/**
 * Packs a .tgz from ./build/package directory.
 */
export function packagePack() {
    return gulp.src("package.json", { read: false })
        .pipe(shell([
            "cd ./build/package && npm pack && mv -f typeorm-*.tgz .."
        ]));
}

/**
 * Publishes a package to npm from ./build/package directory with @next tag.
 */
export function packagePublishNext() {
    return gulp.src("package.json", { read: false })
        .pipe(shell([
            "cd ./build/package && npm publish --tag next"
        ]));
}

/**
 * Copies all sources to the package directory.
 */
export function packageCompile() {
    const tsProject = ts.createProject("tsconfig.json", {
        typescript: require("typescript")
    });
    const tsResult = gulp.src([
        "./src/**/*.ts"
    ])
        .pipe(sourcemaps.init())
        .pipe(tsProject());

    return Promise.all([
        waitForOutput(tsResult.dts.pipe(gulp.dest("./build/package"))),
        waitForOutput(tsResult.js
            .pipe(sourcemaps.write(".", { sourceRoot: "", includeContent: true }))
            .pipe(gulp.dest("./build/package")))
    ]);
}

/**
 * Moves all compiled files to the final package directory.
 */
export function packageMoveCompiledFiles() {
    return gulp.src("./build/package/src/**/*")
        .pipe(gulp.dest("./build/package"));
}

/**
 * Create ESM index file in the final package directory.
 */
export async function packageCreateEsmIndex() {
    const buildDir = "./build/package";
    const cjsIndex = require(`${buildDir}/index.js`);
    const cjsKeys = Object.keys(cjsIndex).filter(key => key !== "default" && !key.startsWith("__"));

    const indexMjsContent =
        'import TypeORM from "./index.js";\n' +
        `const {\n    ${cjsKeys.join(",\n    ")}\n} = TypeORM;\n` +
        `export {\n    ${cjsKeys.join(",\n    ")}\n};\n` +
        'export default TypeORM;\n';

    fs.writeFileSync(`${buildDir}/index.mjs`, indexMjsContent, "utf8");
}

/**
 * Removes /// <reference from compiled sources.
 */
export function packageReplaceReferences() {
    return gulp.src("./build/package/**/*.d.ts")
        .pipe(replace(`/// <reference types="node" />`, ""))
        .pipe(replace(`/// <reference types="chai" />`, ""))
        .pipe(gulp.dest("./build/package"));
}

/**
 * Moves all compiled files to the final package directory.
 */
export async function packageClearPackageDirectory() {
    return del([
        "build/package/src/**"
    ]);
}

/**
 * Change the "private" state of the packaged package.json file to public.
 */
export function packagePreparePackageFile() {
    return gulp.src("./package.json")
        .pipe(replace("\"private\": true,", "\"private\": false,"))
        .pipe(gulp.dest("./build/package"));
}

/**
 * Copies README.md into the package.
 */
export function packageCopyReadme() {
    return gulp.src("./README.md")
        .pipe(replace(/```typescript([\s\S]*?)```/g, "```javascript$1```"))
        .pipe(gulp.dest("./build/package"));
}

/**
 * Copies shims to use typeorm in different environment and conditions file into package.
 */
export function packageCopyShims() {
    return gulp.src(["./extra/typeorm-model-shim.js", "./extra/typeorm-class-transformer-shim.js"])
        .pipe(gulp.dest("./build/package"));
}

/** Creates a package that can be published to npm. */
const packageTask = gulp.series(
    clean,
    gulp.parallel(browserCopySources, browserCopyTemplates),
    gulp.parallel(packageCompile, browserCompile),
    packageMoveCompiledFiles,
    packageCreateEsmIndex,
    gulp.parallel(
        browserClearPackageDirectory,
        packageClearPackageDirectory,
        packageReplaceReferences,
        packagePreparePackageFile,
        packageCopyReadme,
        packageCopyShims
    )
);

export { packageTask as package };
export const pack = gulp.series(packageTask, packagePack);
export const publish = gulp.series(packageTask, packagePublish);

gulp.task("publish-next", gulp.series(packageTask, packagePublishNext));
