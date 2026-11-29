export function persistLocalImage(tempFilePath: string): Promise<string> {
  if (!tempFilePath || typeof uni.saveFile !== "function") {
    return Promise.resolve(tempFilePath);
  }

  return new Promise((resolve) => {
    uni.saveFile({
      tempFilePath,
      success(result) {
        resolve(result.savedFilePath || tempFilePath);
      },
      fail() {
        resolve(tempFilePath);
      },
    });
  });
}

export async function persistLocalImages(paths: string[]) {
  return Promise.all(paths.map((path) => persistLocalImage(path)));
}
