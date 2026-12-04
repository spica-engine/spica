import {Test, TestingModule} from "@nestjs/testing";
import {NotFoundException} from "@nestjs/common";
import {clearStorage, contractSuite, waitForMongoIndexes} from "@spica-server/database-testing";
import {ID_TYPES, IdTypes} from "@spica-server/interface-data";
import {StorageService} from "@spica-server/storage";
import {Default} from "@spica-server/storage";
import {Strategy} from "@spica-server/storage";
import {StorageObject, STORAGE_OPTIONS, STORAGE_REPOSITORY} from "@spica-server/interface-storage";
import {provideRepository, withId, idOf, systemKeyField} from "@spica-server/data";
import {Readable} from "stream";

contractSuite("Storage Service", engine => {
  let module: TestingModule;

  let storageService: StorageService;
  let repository: any;
  let storageObject: StorageObject<Buffer>;
  let strategyInstance: Strategy;
  let storageObjectId: any;

  const newId = () => module.get<IdTypes>(ID_TYPES).forCollection("storage").generate();
  const filterOf = (mongodb: object, postgresql: string) =>
    engine.name == "mongodb" ? mongodb : postgresql;

  const resourceFilter = {include: [], exclude: []};

  const seed = (objects: any[]) =>
    repository.insertAll(
      objects.map(({content: {data, ...content}, ...object}) => ({
        created_at: new Date(),
        updated_at: new Date(),
        ...object,
        content
      }))
    );

  beforeEach(async () => {
    module = await Test.createTestingModule({
      imports: [engine.module()],
      providers: [
        provideRepository(STORAGE_REPOSITORY),
        StorageService,
        {
          provide: Strategy,
          useValue: new Default(process.env.TEST_TMPDIR, "http://insteadof", 0)
        },
        {
          provide: STORAGE_OPTIONS,
          useValue: {totalSizeLimit: 10}
        }
      ]
    }).compile();
    storageService = module.get(StorageService);
    repository = module.get(STORAGE_REPOSITORY);
    strategyInstance = module.get(Strategy);
    await waitForMongoIndexes(engine, module, {storage: ["name_1"]});
    storageObjectId = newId();
    storageObject = withId(
      {
        name: "name",
        url: "url",
        content: {
          data: Buffer.from("abc"),
          type: "type",
          size: 10
        }
      },
      storageObjectId
    );
  }, 120_000);

  afterEach(async () => {
    await clearStorage(engine, module, {mongodb: ["storage"], postgresql: ["storage_objects"]});
    await module.close();
  });

  it("should add storage objects", async () => {
    await expect(
      storageService.insert(
        Array.from(new Array(3), (val, index) => ({
          name: "name" + index,
          content: {
            data: Buffer.from("123"),
            type: index.toString()
          }
        }))
      )
    ).resolves.not.toThrow();

    return await expect(
      storageService
        .getAll(resourceFilter, undefined, true, 30, 0, {[systemKeyField()]: -1})
        .then(result => {
          Array.from(result.data).forEach((val, index) => {
            expect(val.name).toBe("name" + (result.data.length - 1 - index));
            expect(val.content["data"]).toBe(undefined);
            expect(val.content.type).toBe((result.data.length - 1 - index).toString());
            expect(val.created_at).toBeInstanceOf(Date);
            expect(val.updated_at).toBeInstanceOf(Date);
            expect(val.created_at).toEqual(result.data[index].created_at);
            expect(val.updated_at).toEqual(result.data[index].updated_at);
          });
          return result;
        })
    );
  });

  it("should not insert storage object with an already existing name", async () => {
    await storageService
      .insert([
        {
          name: "my_obj",
          content: {
            data: Buffer.from("123"),
            type: "0"
          }
        },
        {
          name: "my_obj",
          content: {
            data: Buffer.from("1234"),
            type: "1"
          }
        }
      ])
      .catch(error => {
        expect(error.response.statusCode).toBe(400);
        expect(error.response.message).toBe("An object with this name already exists.");
      });
  });

  describe("transaction rollback consistency", () => {
    it("should revert storage insert if one of objects failed", async () => {
      const storageObjects = [
        withId(
          {
            name: "name1",
            content: {
              data: Buffer.from("abc1"),
              type: "type1",
              size: 10
            }
          },
          newId()
        ),
        withId(
          {
            name: "name2",
            content: {
              data: Buffer.from("abc2"),
              type: "type2",
              size: 20
            }
          },
          newId()
        ),
        withId(
          {
            name: "name3",
            content: {
              data: Buffer.from("abc3"),
              type: "type3",
              size: 30
            }
          },
          newId()
        )
      ];

      const originalWrite = strategyInstance.write.bind(strategyInstance);
      jest.spyOn(strategyInstance, "write").mockImplementation((id: string, data: Buffer) => {
        if (id === "name2") {
          return Promise.reject("Upload failed for Item");
        }
        return originalWrite(id, data);
      });

      await expect(storageService.insert(storageObjects)).rejects.toThrow(
        "Error: Failed to write object name2 to storage. Reason: Upload failed for Item"
      );

      const insertedObjects = await repository.findByNamePrefix("");
      expect(insertedObjects).toEqual([]);

      const objectPromises = storageObjects.map(storageObject =>
        strategyInstance.read(idOf(storageObject)).catch(e => e.code)
      );
      const result = await Promise.all(objectPromises);
      expect(result).toEqual(["ENOENT", "ENOENT", "ENOENT"]);
    });

    it("should rename a folder together with the objects under it", async () => {
      const folder = withId({name: "docs/", content: {data: Buffer.from(""), type: "inode/directory", size: 0}}, newId());
      const child = withId({name: "docs/a.txt", content: {data: Buffer.from("abc"), type: "text/plain", size: 3}}, newId());
      await storageService.insert([folder, child]);

      await storageService.updateMeta(idOf(folder), "papers/");

      expect(await strategyInstance.read("papers/a.txt")).toEqual(Buffer.from("abc"));
      expect(await strategyInstance.read("docs/a.txt").catch(e => e.code)).toBe("ENOENT");
      expect((await repository.findByNamePrefix("papers/")).map(o => o.name).sort()).toEqual([
        "papers/",
        "papers/a.txt"
      ]);
    });

    it("should revert updateMeta when the rename of the names fails", async () => {
      await storageService.insert([storageObject]);
      const originalName = storageObject.name;
      const newName = "renamed_object";

      jest.spyOn(repository, "renamePrefix").mockRejectedValueOnce(new Error("rename failed"));

      await expect(storageService.updateMeta(storageObjectId, newName)).rejects.toThrow(
        "rename failed"
      );

      const storedContent = await strategyInstance.read(originalName);
      expect(storedContent).toEqual(Buffer.from("abc"));

      // Reading the new name should fail (it was rolled back)
      const errorCode = await strategyInstance.read(newName).catch(e => e.code);
      expect(errorCode).toBe("ENOENT");
    });
  });

  it("should update storage object", async () => {
    await expect(storageService.insert([storageObject])).resolves.not.toThrow();

    await new Promise(resolve => setTimeout(resolve, 50)); // ensure updated_at is later than created_at
    const updatedData = withId(
      {
        name: "new name",
        url: "new_url",
        content: {
          data: Buffer.from("cba"),
          type: "newtype",
          size: 10
        }
      },
      storageObjectId
    );
    await expect(storageService.update(storageObjectId, updatedData)).resolves.not.toThrow();

    const insertedObject = await storageService.get(storageObjectId);
    const createdAt = insertedObject.created_at;
    const updatedAt = insertedObject.updated_at;

    return await expect(
      storageService.get(storageObjectId).then(result => {
        expect(result).toEqual(
          withId(
            {
              name: "new name",
              url: "new_url",
              created_at: createdAt,
              updated_at: updatedAt,
              content: {
                data: Buffer.from("cba"),
                type: "newtype",
                size: 10
              }
            },
            storageObjectId
          )
        );
        expect(result.updated_at.getTime()).toBeGreaterThan(createdAt.getTime());
        return result;
      })
    ).resolves.not.toThrow();
  });

  it("should delete single storage object by id", async () => {
    await expect(storageService.insert([storageObject])).resolves.not.toThrow();
    await expect(storageService.delete(storageObjectId)).resolves.not.toThrow();
    return await expect(storageService.get(storageObjectId)).resolves.toBeNull();
  });

  it("should delete single storage object by name", async () => {
    await expect(storageService.insert([storageObject])).resolves.not.toThrow();
    await expect(storageService.delete("name")).resolves.not.toThrow();
    return await expect(storageService.get(storageObjectId)).resolves.toBeNull();
  });

  it("should delete multiple storage objects", async () => {
    const object1Id = newId();
    const object2Id = newId();
    const object3Id = newId();
    const object4Id = newId();

    const testObjects = [
      withId(
        {
          name: "file1.txt",
          content: {
            data: Buffer.from("content1"),
            type: "text/plain",
            size: 8
          }
        },
        object1Id
      ),
      withId(
        {
          name: "file2.txt",
          content: {
            data: Buffer.from("content2"),
            type: "text/plain",
            size: 8
          }
        },
        object2Id
      ),
      withId(
        {
          name: "file3.txt",
          content: {
            data: Buffer.from("content3"),
            type: "text/plain",
            size: 8
          }
        },
        object3Id
      ),
      withId(
        {
          name: "file4.txt",
          content: {
            data: Buffer.from("content4"),
            type: "text/plain",
            size: 8
          }
        },
        object4Id
      )
    ];

    await storageService.insert(testObjects);
    const idsToDelete = [object1Id, object2Id, object3Id];
    await expect(storageService.deleteManyByIds(idsToDelete)).resolves.not.toThrow();

    await expect(storageService.get(object1Id)).resolves.toBeNull();
    await expect(storageService.get(object2Id)).resolves.toBeNull();
    await expect(storageService.get(object3Id)).resolves.toBeNull();

    const remainingObject = await storageService.get(object4Id);
    expect(remainingObject).not.toBeNull();
    expect(remainingObject.name).toBe("file4.txt");
  });

  it("should delete folder with nested sub-resources at multiple levels", async () => {
    const folderId = newId();
    const subFolder1Id = newId();
    const subFolder2Id = newId();
    const nestedFileId = newId();
    const deepNestedFileId = newId();
    const rootFileId = newId();

    const remainingData = withId(
      {
        name: "readme.txt",
        content: {
          data: Buffer.from("readme content"),
          type: "text/plain",
          size: 14
        }
      },
      rootFileId
    );
    const testData = [
      withId(
        {
          name: "documents/",
          content: {
            data: Buffer.from(""),
            type: "application/octet-stream",
            size: 0
          }
        },
        folderId
      ),
      withId(
        {
          name: "documents/work/",
          content: {
            data: Buffer.from(""),
            type: "application/octet-stream",
            size: 0
          }
        },
        subFolder1Id
      ),
      withId(
        {
          name: "documents/work/projects/",
          content: {
            data: Buffer.from(""),
            type: "application/octet-stream",
            size: 0
          }
        },
        subFolder2Id
      ),
      withId(
        {
          name: "documents/work/report.pdf",
          content: {
            data: Buffer.from("report data"),
            type: "application/pdf",
            size: 11
          }
        },
        nestedFileId
      ),
      withId(
        {
          name: "documents/work/projects/project1.docx",
          content: {
            data: Buffer.from("project data"),
            type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            size: 12
          }
        },
        deepNestedFileId
      ),
      remainingData
    ];

    await expect(storageService.insert(testData)).resolves.not.toThrow();

    let allItems = await storageService.getAll(resourceFilter, undefined, false, 10, 0, {});
    expect(allItems.length).toBe(6);

    await expect(storageService.delete(folderId)).resolves.not.toThrow();

    const expectedRemainingData = {
      ...remainingData,
      content: {...remainingData.content, data: Buffer.from("readme content")}
    };
    await expect(
      Promise.all([
        storageService.get(folderId),
        storageService.get(subFolder1Id),
        storageService.get(subFolder2Id),
        storageService.get(nestedFileId),
        storageService.get(deepNestedFileId),
        // should be unaffected
        storageService.get(rootFileId)
      ])
    ).resolves.toEqual([null, null, null, null, null, expectedRemainingData]);

    const remainingItems = await storageService.getAll(resourceFilter, undefined, false, 10, 0, {});
    expect(remainingItems.length).toBe(1);
    expect(remainingItems[0].name).toEqual("readme.txt");
  });

  describe("filter", () => {
    beforeEach(async () => {
      const storageObjects = [
        {
          name: "object1",
          content: {data: Buffer.from(""), type: "type1"}
        },
        {
          name: "object2",
          content: {data: Buffer.from(""), type: "type2"}
        }
      ];
      await seed(storageObjects);
    });

    it("should filter by name", async () => {
      const res = await storageService.getAll(
        resourceFilter,
        filterOf({name: "object1"}, "document.name == 'object1'"),
        false,
        0,
        0,
        {}
      );
      expect(res.map(r => r.name)).toEqual(["object1"]);
    });

    it("should filter by content type", async () => {
      const res = await storageService.getAll(
        resourceFilter,
        filterOf({"content.type": "type1"}, "document.content.type == 'type1'"),
        false,
        0,
        0,
        {}
      );
      expect(res.map(r => r.content.type)).toEqual(["type1"]);
    });

    it("should filter by created_at", async () => {
      const allObjects = await storageService.getAll(resourceFilter, undefined, false, 0, 0, {});
      const targetDate = allObjects[0].created_at;

      const resGte = await storageService.getAll(
        resourceFilter,
        filterOf(
          {created_at: {$gte: targetDate}},
          `document.created_at >= '${targetDate.toISOString()}'`
        ),
        false,
        0,
        0,
        {}
      );
      expect(resGte.length).toBeGreaterThan(0);
      expect(resGte.some(r => r.name == "object1")).toBe(true);

      const resLt = await storageService.getAll(
        resourceFilter,
        filterOf(
          {created_at: {$lt: targetDate}},
          `document.created_at < '${targetDate.toISOString()}'`
        ),
        false,
        0,
        0,
        {}
      );
      expect(resLt).toEqual([]);
    });

    it("should filter by updated_at", async () => {
      const allObjects = await storageService.getAll(resourceFilter, undefined, false, 0, 0, {});
      const targetDate = allObjects[0].updated_at;

      const res1 = await storageService.getAll(
        resourceFilter,
        filterOf(
          {updated_at: {$gte: targetDate}},
          `document.updated_at >= '${targetDate.toISOString()}'`
        ),
        false,
        0,
        0,
        {}
      );
      expect(res1.some(r => r.name == "object1")).toBe(true);

      const res2 = await storageService.getAll(
        resourceFilter,
        filterOf(
          {updated_at: {$lt: targetDate}},
          `document.updated_at < '${targetDate.toISOString()}'`
        ),
        false,
        0,
        0,
        {}
      );
      expect(res2).toEqual([]);
    });
  });

  it("should filter, limit skip and sort and not paginate ", async () => {
    const storageObjects = [
      {
        name: "object1",
        content: {data: Buffer.from(""), type: "type1"}
      },
      {
        name: "object2",
        content: {data: Buffer.from(""), type: "type2"}
      },
      {
        name: "object3",
        content: {data: Buffer.from(""), type: "type3"}
      },
      {
        name: "won't_pass_filter",
        content: {data: Buffer.from(""), type: "type4"}
      }
    ];
    await seed(storageObjects);
    const res = await storageService.getAll(
      resourceFilter,
      filterOf({name: {$regex: "^object"}}, "regex(document.name, '^object')"),
      false,
      2,
      1,
      {
        name: -1
      }
    );
    expect(res.map(r => r.name)).toEqual(["object2", "object1"]);
  });

  describe("sorts", () => {
    let storageObjects: StorageObject<Buffer>[];
    beforeEach(async () => {
      storageObjects = Array.from(new Array(3), (val, index) => ({
        name: "name" + (2 - index),
        content: {
          data: Buffer.from(""),
          type: ""
        }
      }));
      await seed(storageObjects);
    });

    it("should sort storage objects descend by name", async () => {
      return await expect(
        storageService.getAll(resourceFilter, undefined, true, 3, 0, {name: -1}).then(result => {
          expect(result.data[0].name).toBe("name2");
          expect(result.data[1].name).toBe("name1");
          expect(result.data[2].name).toBe("name0");
          return result;
        })
      ).resolves.not.toThrow();
    });

    it("should sort storage objects ascend by name", async () => {
      return await expect(
        storageService.getAll(resourceFilter, undefined, true, 3, 0, {name: 1}).then(result => {
          expect(result.data[0].name).toBe("name0");
          expect(result.data[1].name).toBe("name1");
          expect(result.data[2].name).toBe("name2");
          return result;
        })
      ).resolves.not.toThrow();
    });

    it("should sort storage objects descend by date", async () => {
      return await expect(
        storageService
          .getAll(resourceFilter, undefined, true, 3, 0, {[systemKeyField()]: -1})
          .then(result => {
            expect(result.data[0].name).toBe("name0");
            expect(result.data[1].name).toBe("name1");
            expect(result.data[2].name).toBe("name2");
            return result;
          })
      ).resolves.not.toThrow();
    });

    it("should sort storage objects ascend by date", async () => {
      return await expect(
        storageService
          .getAll(resourceFilter, undefined, true, 3, 0, {[systemKeyField()]: 1})
          .then(result => {
            expect(result.data[0].name).toBe("name2");
            expect(result.data[1].name).toBe("name1");
            expect(result.data[2].name).toBe("name0");
            return result;
          })
      ).resolves.not.toThrow();
    });
  });

  describe("sorts with timestamp delays", () => {
    beforeEach(async () => {
      await storageService.insert([
        {
          name: "name2",
          content: {
            data: Buffer.from(""),
            type: ""
          }
        }
      ]);
      await new Promise(resolve => setTimeout(resolve, 10));

      await storageService.insert([
        {
          name: "name1",
          content: {
            data: Buffer.from(""),
            type: ""
          }
        }
      ]);
      await new Promise(resolve => setTimeout(resolve, 10));

      await storageService.insert([
        {
          name: "name0",
          content: {
            data: Buffer.from(""),
            type: ""
          }
        }
      ]);
    });

    it("should sort storage objects descend by created_at", async () => {
      return await expect(
        storageService
          .getAll(resourceFilter, undefined, true, 3, 0, {created_at: -1})
          .then(result => {
            expect(result.data[0].name).toBe("name0");
            expect(result.data[1].name).toBe("name1");
            expect(result.data[2].name).toBe("name2");
            return result;
          })
      ).resolves.not.toThrow();
    });

    it("should sort storage objects ascend by created_at", async () => {
      return await expect(
        storageService
          .getAll(resourceFilter, undefined, true, 3, 0, {created_at: 1})
          .then(result => {
            expect(result.data[0].name).toBe("name2");
            expect(result.data[1].name).toBe("name1");
            expect(result.data[2].name).toBe("name0");
            return result;
          })
      ).resolves.not.toThrow();
    });

    it("should sort storage objects descend by updated_at", async () => {
      return await expect(
        storageService
          .getAll(resourceFilter, undefined, true, 3, 0, {updated_at: -1})
          .then(result => {
            expect(result.data[0].name).toBe("name0");
            expect(result.data[1].name).toBe("name1");
            expect(result.data[2].name).toBe("name2");
            return result;
          })
      ).resolves.not.toThrow();
    });

    it("should sort storage objects ascend by updated_at", async () => {
      return await expect(
        storageService
          .getAll(resourceFilter, undefined, true, 3, 0, {updated_at: 1})
          .then(result => {
            expect(result.data[0].name).toBe("name2");
            expect(result.data[1].name).toBe("name1");
            expect(result.data[2].name).toBe("name0");
            return result;
          })
      ).resolves.not.toThrow();
    });
  });
  describe("storage size limit", () => {
    const MB = Math.pow(10, 6); // 1mb = 10^6 byte
    let storageObjects = [];

    it("should skip validation if total size limit was not provided", async () => {
      module = await Test.createTestingModule({
        imports: [engine.module()],
        providers: [
          provideRepository(STORAGE_REPOSITORY),
          StorageService,
          {
            provide: Strategy,
            useValue: new Default(process.env.TEST_TMPDIR, "http://insteadof", 0)
          },
          {
            provide: STORAGE_OPTIONS,
            useValue: {}
          }
        ]
      }).compile();
      storageService = module.get(StorageService);
      repository = module.get(STORAGE_REPOSITORY);

      const [insertedObj] = await storageService.insert([
        withId(
          {
            name: "name",
            url: "url",
            content: {
              data: Buffer.from(""),
              type: "text/plain",
              size: 100 * MB
            }
          },
          newId()
        )
      ]);

      expect(insertedObj.content.size).toEqual(100 * MB);
    });

    beforeEach(async () => {
      storageObjects = [
        withId(
          {
            name: "name",
            url: "url",
            content: {
              data: Buffer.from(""),
              type: "text/plain",
              size: 4.5 * MB
            }
          },
          newId()
        ),
        withId(
          {
            name: "name2",
            url: "url2",
            content: {
              data: Buffer.from(""),
              type: "text/plain",
              size: 4.5 * MB
            }
          },
          newId()
        )
      ];
      await seed(storageObjects);
    });

    describe("insert", () => {
      it("should insert if it won't exceed the limit", async () => {
        const storageObject = withId(
          {
            name: "name3",
            url: "url",
            content: {
              data: Buffer.from(""),
              type: "text/plain",
              size: 1 * MB
            }
          },
          newId()
        );

        const [insertedObj] = await storageService.insert([storageObject]);
        expect(idOf(insertedObj)).toEqual(idOf(storageObject));
      });

      it("should not insert if it exceed the limit", async () => {
        const storageObject = withId(
          {
            name: "name3",
            url: "url",
            content: {
              data: Buffer.from(""),
              type: "text/plain",
              size: 1.1 * MB
            }
          },
          newId()
        );

        await seed([storageObject]).catch(e => {
          expect(e).toEqual(new Error("Total storage object size limit exceeded"));
        });
      });
    });

    describe("update", () => {
      it("should update if it won't exceed the limit", async () => {
        storageObjects[0].content.size = 5.5 * MB;

        const updatedObj = await storageService.update(idOf(storageObjects[0]), storageObjects[0]);
        expect(updatedObj.content.size).toEqual(5.5 * MB);
      });

      it("should not update if it exceed the limit", async () => {
        storageObjects[0].content.size = 5.6 * MB;

        await storageService.update(idOf(storageObjects[0]), storageObjects[0]).catch(e => {
          expect(e).toEqual(new Error("Total storage object size limit exceeded"));
        });
      });
    });

    describe("browse", () => {
      beforeEach(async () => {
        await clearStorage(engine, module, {mongodb: ["storage"], postgresql: ["storage_objects"]});

        jest.spyOn(strategyInstance, "write").mockResolvedValue(undefined);
        jest.spyOn(strategyInstance, "writeStream").mockResolvedValue(undefined);

        const testFiles = [
          // Root level files
          {name: "root-file1.txt", content: {data: Buffer.from("root1"), type: "text/plain"}},
          {name: "root-file2.txt", content: {data: Buffer.from("root2"), type: "text/plain"}},

          // Root level folders
          {
            name: "photos/",
            content: {data: Buffer.from(""), type: "application/octet-stream", size: 0}
          },
          {
            name: "documents/",
            content: {data: Buffer.from(""), type: "application/octet-stream", size: 0}
          },

          // Photos directory structure
          {
            name: "photos/vacation1.jpg",
            content: {data: Buffer.from("photo1"), type: "image/jpeg"}
          },
          {
            name: "photos/vacation2.jpg",
            content: {data: Buffer.from("photo2"), type: "image/jpeg"}
          },
          {name: "photos/family.jpg", content: {data: Buffer.from("family"), type: "image/jpeg"}},

          // Photos subdirectories (as folder files)
          {
            name: "photos/dogs/",
            content: {data: Buffer.from(""), type: "application/octet-stream", size: 0}
          },
          {
            name: "photos/cats/",
            content: {data: Buffer.from(""), type: "application/octet-stream", size: 0}
          },

          // Photos subdirectory files
          {name: "photos/dogs/buddy.jpg", content: {data: Buffer.from("dog1"), type: "image/jpeg"}},
          {name: "photos/dogs/max.jpg", content: {data: Buffer.from("dog2"), type: "image/jpeg"}},
          {
            name: "photos/cats/whiskers.jpg",
            content: {data: Buffer.from("cat1"), type: "image/jpeg"}
          },

          // Nested deeper folder
          {
            name: "photos/dogs/puppies/",
            content: {data: Buffer.from(""), type: "application/octet-stream", size: 0}
          },

          // Nested deeper file
          {
            name: "photos/dogs/puppies/small.jpg",
            content: {data: Buffer.from("puppy"), type: "image/jpeg"}
          },

          // Documents directory files
          {
            name: "documents/report.pdf",
            content: {data: Buffer.from("report"), type: "application/pdf"}
          },
          {name: "documents/draft.txt", content: {data: Buffer.from("draft"), type: "text/plain"}},

          // Documents subdirectory (as folder file)
          {
            name: "documents/work/",
            content: {data: Buffer.from(""), type: "application/octet-stream", size: 0}
          },

          // Documents subdirectory files
          {
            name: "documents/work/project.docx",
            content: {
              data: Buffer.from("project"),
              type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            }
          }
        ];

        await seed(testFiles);
      });

      describe("browse filter", () => {
        it("should work with wildcard * to match root files", async () => {
          const wildcardResourceFilter = {include: ["*"], exclude: []};

          const result = await storageService.browse(wildcardResourceFilter, "", {}, 20, 0, {
            name: 1
          });
          const names = result.map(r => r.name).sort();
          expect(names).toEqual(["documents/", "photos/", "root-file1.txt", "root-file2.txt"]);
        });

        it("should work with ** to match all files (including nested)", async () => {
          const allFilesResourceFilter = {include: ["**"], exclude: []};

          const result = await storageService.browse(allFilesResourceFilter, "", {}, 20, 0, {
            name: 1
          });
          const names = result.map(r => r.name).sort();
          expect(names).toEqual(["documents/", "photos/", "root-file1.txt", "root-file2.txt"]);
        });

        it("should work with include pattern using /* (single level)", async () => {
          const photosOnlyResourceFilter = {include: ["photos/*"], exclude: []};

          const result = await storageService.browse(photosOnlyResourceFilter, "photos", {}, 10, 0);
          const names = result.map(r => r.name).sort();
          expect(names).toEqual([
            "photos/cats/",
            "photos/dogs/",
            "photos/family.jpg",
            "photos/vacation1.jpg",
            "photos/vacation2.jpg"
          ]);
        });

        it("should work with include pattern using /** (all nested levels)", async () => {
          const photosAllResourceFilter = {include: ["photos/**"], exclude: []};

          const result = await storageService.browse(photosAllResourceFilter, "photos", {}, 20, 0);
          const names = result.map(r => r.name).sort();
          expect(names).toEqual([
            "photos/cats/",
            "photos/dogs/",
            "photos/family.jpg",
            "photos/vacation1.jpg",
            "photos/vacation2.jpg"
          ]);
        });

        it("should work with include all except for a single file", async () => {
          const photosAllResourceFilter = {
            include: ["photos/**"],
            exclude: ["photos/vacation2.jpg"]
          };

          const result = await storageService.browse(photosAllResourceFilter, "photos", {}, 20, 0);
          const names = result.map(r => r.name).sort();
          expect(names).toEqual([
            "photos/cats/",
            "photos/dogs/",
            "photos/family.jpg",
            "photos/vacation1.jpg"
          ]);
        });

        it("shouldn't get docs from documents since policy is restrictive", async () => {
          const documentsOnlyResourceFilter = {include: ["*"], exclude: []};
          const result = await storageService.browse(
            documentsOnlyResourceFilter,
            "documents",
            {},
            10,
            0,
            {name: 1}
          );
          const names = result.map(r => r.name);
          expect(names).toEqual([]);
        });

        it("should respect path-based directory browsing", async () => {
          const allowAllResourceFilter = {include: ["**"], exclude: []};

          const documentsResult = await storageService.browse(
            allowAllResourceFilter,
            "documents",
            {},
            10,
            0
          );
          const documentsNames = documentsResult.map(r => r.name).sort();
          expect(documentsNames).toEqual([
            "documents/draft.txt",
            "documents/report.pdf",
            "documents/work/"
          ]);

          const workResult = await storageService.browse(
            allowAllResourceFilter,
            "documents/work",
            {},
            10,
            0
          );
          const workNames = workResult.map(r => r.name);
          expect(workNames).toEqual(["documents/work/project.docx"]);
        });

        it("should work with exact file matching", async () => {
          const exactFileResourceFilter = {include: ["photos/family.jpg"], exclude: []};

          const result = await storageService.browse(exactFileResourceFilter, "", {}, 10, 0);
          const names = result.map(r => r.name);
          expect(names).toEqual(["photos/"]);

          const photosResult = await storageService.browse(
            exactFileResourceFilter,
            "photos",
            {},
            10,
            0
          );
          const photosNames = photosResult.map(r => r.name);
          expect(photosNames).toEqual(["photos/family.jpg"]);
        });
      });

      describe("user filter", () => {
        it("should apply policies and also filter by content type", async () => {
          const photosResourceFilter = {include: ["photos/*"], exclude: []};

          const contentResult = await storageService.browse(
            photosResourceFilter,
            "photos",
            filterOf({"content.type": "image/jpeg"}, "document.content.type == 'image/jpeg'"),
            10,
            0
          );
          expect(contentResult.map(r => r.name).sort()).toEqual([
            "photos/family.jpg",
            "photos/vacation1.jpg",
            "photos/vacation2.jpg"
          ]);
        });

        it("should apply policies and also filter by name regex", async () => {
          const photosResourceFilter = {include: ["photos/*"], exclude: []};

          const nameResult = await storageService.browse(
            photosResourceFilter,
            "photos",
            filterOf({name: {$regex: "vacation"}}, "regex(document.name, 'vacation')"),
            10,
            0
          );
          expect(nameResult.map(r => r.name).sort()).toEqual([
            "photos/vacation1.jpg",
            "photos/vacation2.jpg"
          ]);
        });
      });

      describe("limit, skip and sort", () => {
        it("should apply limit, skip and sort together", async () => {
          const photosResourceFilter = {include: ["photos/*"], exclude: []};

          const result = await storageService.browse(photosResourceFilter, "photos", {}, 2, 1, {
            name: -1
          });
          expect(result.map(r => r.name)).toEqual(["photos/vacation1.jpg", "photos/family.jpg"]);
        });
      });
    });
  });

  describe("proxyRead", () => {
    it("should throw NotFoundException when object is not found by id", async () => {
      await expect(storageService.proxyRead(newId(), {})).rejects.toThrow(NotFoundException);
    });

    it("should throw NotFoundException when object is not found by name", async () => {
      await expect(storageService.proxyRead("nonexistent", {})).rejects.toThrow(NotFoundException);
    });

    it("should delegate to strategy.proxyRead with object name when found by id", async () => {
      await storageService.insert([storageObject]);
      const mockProxyResult = {
        stream: Readable.from(Buffer.from("data")),
        headers: {"content-type": "text/plain"},
        statusCode: 200
      };
      jest.spyOn(strategyInstance, "proxyRead").mockResolvedValueOnce(mockProxyResult);

      const result = await storageService.proxyRead(storageObjectId, {range: "bytes=0-10"});

      expect(result).toBe(mockProxyResult);
      expect(strategyInstance.proxyRead).toHaveBeenCalledWith(
        "name",
        {range: "bytes=0-10"},
        expect.objectContaining({name: "name"})
      );
    });

    it("should delegate to strategy.proxyRead when found by name string", async () => {
      await storageService.insert([storageObject]);
      const mockProxyResult = {
        stream: null,
        headers: {etag: '"abc"'},
        statusCode: 304
      };
      jest.spyOn(strategyInstance, "proxyRead").mockResolvedValueOnce(mockProxyResult);

      const result = await storageService.proxyRead("name", {});

      expect(result).toBe(mockProxyResult);
      expect(strategyInstance.proxyRead).toHaveBeenCalledWith(
        "name",
        {},
        expect.objectContaining({name: "name"})
      );
    });
  });
});
