import {describeBucket, BucketSchemaError} from "@spica-server/data-postgresql";

describe("bucket metadata", () => {
  const bucketId = "0198a7e0-7b1c-7d2e-9f3a-4b5c6d7e8f90";

  const bucket = (extra: object = {}) =>
    ({
      title: "b",
      primary: "id",
      acl: {read: "", write: ""},
      properties: {id: {type: "uuid", options: {generated: true}}, title: {type: "string"}},
      ...extra
    }) as any;

  describe("primary key", () => {
    it("should be the primary property, with the type of that property", () => {
      const metadata = describeBucket(bucketId, bucket());

      expect(metadata.main.name).toBe(`bucket_${bucketId}`);
      expect(metadata.primaryKey).toEqual({
        field: "id",
        type: "uuid",
        generated: true,
        column: "id"
      });
    });

    it.each([
      ["uuid", "uuid"],
      ["integer", "integer"],
      ["bigint", "bigint"],
      ["string", "text"]
    ])("should be a %s key on a %s property", (propertyType, keyType) => {
      const metadata = describeBucket(
        bucketId,
        bucket({primary: "key", properties: {key: {type: propertyType}}})
      );

      expect(metadata.primaryKey).toMatchObject({field: "key", type: keyType, generated: false});
      expect(metadata.columnOf(["key"])).toMatchObject({type: keyType, notNull: true});
    });

    it("should be generated when the property says so", () => {
      const metadata = describeBucket(
        bucketId,
        bucket({primary: "n", properties: {n: {type: "bigint", options: {generated: true}}}})
      );

      expect(metadata.primaryKey.generated).toBe(true);
    });

    it("should be refused without a primary property or with one that cannot hold a key", () => {
      expect(() => describeBucket(bucketId, bucket({primary: undefined}))).toThrow(
        BucketSchemaError
      );
      expect(() => describeBucket(bucketId, bucket({primary: "nope"}))).toThrow(BucketSchemaError);
      expect(() =>
        describeBucket(bucketId, bucket({primary: "n", properties: {n: {type: "number"}}}))
      ).toThrow('primary must name a uuid, integer, bigint or string property, but "n" does not.');
    });
  });

  describe("describeBucket", () => {
    it("should map scalar property types to column types", () => {
      const properties = {
        id: {type: "uuid"},
        s: {type: "string"},
        t: {type: "textarea"},
        r: {type: "richtext"},
        c: {type: "color"},
        f: {type: "storage"},
        h: {type: "hash"},
        e: {type: "encrypted"},
        n: {type: "number"},
        b: {type: "boolean"},
        d: {type: "date"},
        j: {type: "json"},
        u: {type: "uuid"},
        i: {type: "integer"},
        g: {type: "bigint"}
      };

      const metadata = describeBucket(bucketId, bucket({properties}));

      expect(metadata.main.columns.map(column => [column.name, column.type])).toEqual([
        ["id", "uuid"],
        ["s", "text"],
        ["t", "text"],
        ["r", "text"],
        ["c", "text"],
        ["f", "text"],
        ["h", "text"],
        ["e", "text"],
        ["e__hash", "text"],
        ["n", "double precision"],
        ["b", "boolean"],
        ["d", "timestamptz"],
        ["j", "jsonb"],
        ["u", "uuid"],
        ["i", "integer"],
        ["g", "bigint"]
      ]);
    });

    it("should make required properties and the key not null", () => {
      const metadata = describeBucket(bucketId, bucket({required: ["title"]}));

      expect(metadata.columnOf(["id"]).notNull).toBe(true);
      expect(metadata.columnOf(["title"]).notNull).toBe(true);
      expect(describeBucket(bucketId, bucket()).columnOf(["title"]).notNull).toBe(false);
    });

    it("should carry enum values", () => {
      const metadata = describeBucket(
        bucketId,
        bucket({
          properties: {id: {type: "uuid"}, kind: {type: "string", enum: ["a", "b"]}}
        })
      );

      expect(metadata.columnOf(["kind"]).enum).toEqual(["a", "b"]);
      expect(metadata.columnOf(["id"]).enum).toBeUndefined();
    });

    it("should find no column for an unknown property", () => {
      expect(describeBucket(bucketId, bucket()).columnOf(["nope"])).toBeUndefined();
    });

    it("should reject properties that need structures this part does not build yet", () => {
      const properties = {
        id: {type: "uuid"},
        title: {type: "object", options: {translate: true}, properties: {a: {type: "string"}}},
        rows: {
          type: "array",
          items: {type: "object", properties: {label: {type: "string", options: {translate: true}}}}
        },
        matrix: {type: "array", items: {type: "array", items: {type: "number"}}}
      };

      expect(() => describeBucket(bucketId, bucket({properties}))).toThrow(
        "Properties are not supported on PostgreSQL yet: title (translated object), rows (translated string inside an array), matrix (array of nested array)."
      );
    });

    describe("locations", () => {
      const properties = {
        id: {type: "uuid"},
        title: {type: "string"},
        place: {type: "location"},
        stops: {type: "array", items: {type: "location"}}
      };

      it("should store a location in a point column, also as array items", () => {
        const metadata = describeBucket(bucketId, bucket({properties}));

        expect(metadata.columnOf(["place"])).toMatchObject({name: "place", type: "point"});
        expect(metadata.columnOf(["stops"])).toMatchObject({name: "_value", type: "point"});
      });

      it("should index a location with a gist index", () => {
        const metadata = describeBucket(
          bucketId,
          bucket({properties, indexes: [{definition: {place: "2dsphere"}, options: {}}]})
        );

        expect(metadata.main.indexes).toEqual([
          {
            table: metadata.main.name,
            name: `bucket_${bucketId}_place_ix`,
            method: "gist",
            unique: false,
            columns: [{name: "place", order: "asc"}]
          }
        ]);
      });
    });

    describe("translated properties", () => {
      it("should keep the values of a translated property in a table keyed by locale", () => {
        const metadata = describeBucket(
          bucketId,
          bucket({
            properties: {
              id: {type: "uuid"},
              name: {type: "string", options: {translate: true}},
              size: {type: "number", options: {translate: true}}
            }
          })
        );

        expect(metadata.main.columns.map(column => column.name)).toEqual(["id"]);
        const [name, size] = metadata.children;
        expect(name.name).toBe(`bucket_${bucketId}__name`);
        expect(name.keyColumns).toEqual(["_parent", "_locale"]);
        expect(name.columns.map(column => [column.name, column.type, column.notNull])).toEqual([
          ["_parent", "uuid", true],
          ["_locale", "text", true],
          ["_value", "text", true]
        ]);
        expect(name.foreignKeys.map(key => [key.column, key.table, key.onDelete])).toEqual([
          ["_parent", `bucket_${bucketId}`, "CASCADE"]
        ]);
        expect(size.columns[2].type).toBe("double precision");
        expect(metadata.columnOf(["name"])).toMatchObject({table: name.name, name: "_value"});
      });

      it("should translate a property inside an object", () => {
        const metadata = describeBucket(
          bucketId,
          bucket({
            properties: {
              id: {type: "uuid"},
              seo: {
                type: "object",
                properties: {title: {type: "string", options: {translate: true}}}
              }
            }
          })
        );

        expect(metadata.children.map(table => table.name)).toEqual([
          `bucket_${bucketId}__seo__title`
        ]);
      });

      it("should carry the enum to the value column", () => {
        const metadata = describeBucket(
          bucketId,
          bucket({
            properties: {
              id: {type: "uuid"},
              state: {type: "string", enum: ["a", "b"], options: {translate: true}}
            }
          })
        );

        expect(metadata.columnOf(["state"]).enum).toEqual(["a", "b"]);
      });
    });

    describe("relations", () => {
      const target = {
        table: "bucket_target",
        primaryKey: {field: "n", type: "bigint" as const, generated: true, column: "n"}
      };
      const targets = (id: string) => (id == "target" ? target : undefined);
      const relation = (relationType: string, bucketId = "target") => ({
        type: "relation",
        bucketId,
        relationType
      });

      it("should add a foreign key column typed after the target key for a onetoone relation", () => {
        const metadata = describeBucket(
          bucketId,
          bucket({properties: {id: {type: "uuid"}, owner: relation("onetoone")}}),
          targets
        );

        expect(metadata.columnOf(["owner"])).toMatchObject({
          name: "owner",
          type: "bigint",
          notNull: false
        });
        expect(metadata.main.foreignKeys).toEqual([
          {
            name: `bucket_${bucketId}_owner_fk`,
            column: "owner",
            table: "bucket_target",
            referencedColumn: "n",
            onDelete: "SET NULL"
          }
        ]);
      });

      it("should restrict deleting the target of a required relation", () => {
        const metadata = describeBucket(
          bucketId,
          bucket({
            properties: {id: {type: "uuid"}, owner: relation("onetoone")},
            required: ["owner"]
          }),
          targets
        );

        expect(metadata.main.foreignKeys[0].onDelete).toBe("RESTRICT");
        expect(metadata.columnOf(["owner"]).notNull).toBe(true);
      });

      it("should give a onetomany relation a link table with the target in a column", () => {
        const metadata = describeBucket(
          bucketId,
          bucket({properties: {id: {type: "uuid"}, friends: relation("onetomany")}}),
          targets
        );

        const [link] = metadata.children;
        expect(link.name).toBe(`bucket_${bucketId}__friends`);
        expect(link.columns.map(column => [column.name, column.type])).toEqual([
          ["_parent", "uuid"],
          ["_position", "integer"],
          ["_target", "bigint"]
        ]);
        expect(link.foreignKeys.map(key => [key.column, key.table, key.onDelete])).toEqual([
          ["_parent", `bucket_${bucketId}`, "CASCADE"],
          ["_target", "bucket_target", "CASCADE"]
        ]);
        expect(metadata.columnOf(["friends"])).toMatchObject({table: link.name, name: "_target"});
      });

      it("should resolve a relation to the bucket itself without a lookup", () => {
        const metadata = describeBucket(
          bucketId,
          bucket({properties: {id: {type: "uuid"}, parent: relation("onetoone", bucketId)}})
        );

        expect(metadata.main.foreignKeys[0]).toMatchObject({
          table: `bucket_${bucketId}`,
          referencedColumn: "id"
        });
      });

      it("should refuse a relation to a bucket that cannot be found", () => {
        expect(() =>
          describeBucket(
            bucketId,
            bucket({properties: {id: {type: "uuid"}, owner: relation("onetoone", "missing")}}),
            targets
          )
        ).toThrow('Relation "owner" refers to the bucket "missing", which does not exist.');
      });
    });

    describe("encrypted properties", () => {
      const secrets = {
        id: {type: "uuid"},
        secret: {type: "encrypted"},
        profile: {type: "object", properties: {pin: {type: "encrypted"}}},
        list: {type: "array", items: {type: "encrypted"}}
      };

      it("should add a text column for the hash next to the text column of the value", () => {
        const metadata = describeBucket(bucketId, bucket({properties: secrets}));

        expect(
          metadata.main.columns.map(column => [column.name, column.path, column.type])
        ).toEqual(
          expect.arrayContaining([
            ["secret", ["secret"], "text"],
            ["secret__hash", ["secret", "hash"], "text"],
            ["profile__pin", ["profile", "pin"], "text"],
            ["profile__pin__hash", ["profile", "pin", "hash"], "text"]
          ])
        );
        expect(metadata.columnOf(["secret", "hash"])?.name).toBe("secret__hash");
      });

      it("should not add a hash column for the items of a list", () => {
        const metadata = describeBucket(bucketId, bucket({properties: secrets}));
        const items = metadata.children.find(table => table.path.join(".") == "list")!;

        expect(items.columns.map(column => column.name)).toEqual([
          "_parent",
          "_position",
          "_value"
        ]);
      });

      it("should require the hash when the value is required", () => {
        const metadata = describeBucket(
          bucketId,
          bucket({properties: secrets, required: ["secret"]})
        );

        expect(metadata.columnOf(["secret", "hash"])?.notNull).toBe(true);
        expect(metadata.columnOf(["profile", "pin", "hash"])?.notNull).toBe(false);
      });

      it("should refuse a property that takes the name of a hash column", () => {
        expect(() =>
          describeBucket(
            bucketId,
            bucket({
              properties: {
                id: {type: "uuid"},
                secret: {type: "encrypted"},
                secret__hash: {type: "string"}
              }
            })
          )
        ).toThrow(BucketSchemaError);
      });
    });

    describe("objects", () => {
      const address = {
        type: "object",
        required: ["city"],
        properties: {
          city: {type: "string"},
          geo: {
            type: "object",
            required: ["lat"],
            properties: {lat: {type: "number"}, lng: {type: "number"}}
          }
        }
      };

      it("should flatten an object into prefixed columns of the main table", () => {
        const metadata = describeBucket(
          bucketId,
          bucket({properties: {id: {type: "uuid"}, address}})
        );

        expect(metadata.children).toEqual([]);
        expect(
          metadata.main.columns.map(column => [column.name, column.type, column.path.join(".")])
        ).toEqual([
          ["id", "uuid", "id"],
          ["address__city", "text", "address.city"],
          ["address__geo__lat", "double precision", "address.geo.lat"],
          ["address__geo__lng", "double precision", "address.geo.lng"]
        ]);
        expect(metadata.columnOf(["address", "geo", "lat"]).name).toBe("address__geo__lat");
      });

      it("should only require the children of an object that is itself required", () => {
        const optional = describeBucket(
          bucketId,
          bucket({properties: {id: {type: "uuid"}, address}})
        );
        const required = describeBucket(
          bucketId,
          bucket({properties: {id: {type: "uuid"}, address}, required: ["address"]})
        );

        expect(optional.main.columns.map(column => column.notNull)).toEqual([
          true,
          false,
          false,
          false
        ]);
        expect(required.main.columns.map(column => column.notNull)).toEqual([
          true,
          true,
          false,
          false
        ]);
      });

      it("should keep an object without declared properties as a jsonb column", () => {
        const metadata = describeBucket(
          bucketId,
          bucket({properties: {id: {type: "uuid"}, extra: {type: "object"}}})
        );

        expect(metadata.columnOf(["extra"])).toMatchObject({name: "extra", type: "jsonb"});
      });

      it("should reject two properties that flatten to the same column", () => {
        expect(() =>
          describeBucket(
            bucketId,
            bucket({
              properties: {
                id: {type: "uuid"},
                a__b: {type: "string"},
                a: {type: "object", properties: {b: {type: "string"}}}
              }
            })
          )
        ).toThrow(/both map to "a__b"/);
      });
    });

    describe("arrays", () => {
      it("should give an array of scalars a child table keyed by the parent and the position", () => {
        const metadata = describeBucket(
          bucketId,
          bucket({
            properties: {
              id: {type: "uuid"},
              tags: {type: "array", items: {type: "string"}},
              scores: {type: "multiselect", items: {type: "string", enum: ["a", "b"]}}
            }
          })
        );

        expect(metadata.children.map(table => table.name)).toEqual([
          `bucket_${bucketId}__tags`,
          `bucket_${bucketId}__scores`
        ]);
        const [tags, scores] = metadata.children;
        expect(tags.keyColumns).toEqual(["_parent", "_position"]);
        expect(tags.columns.map(column => [column.name, column.type, column.notNull])).toEqual([
          ["_parent", "uuid", true],
          ["_position", "integer", true],
          ["_value", "text", true]
        ]);
        expect(tags.foreignKeys.map(key => key.column)).toEqual(["_parent"]);
        expect(scores.columns[2].enum).toEqual(["a", "b"]);
        expect(metadata.columnOf(["tags"])).toMatchObject({table: tags.name, name: "_value"});
        expect(metadata.columnOf(["tags", "[]"])).toMatchObject({table: tags.name, name: "_value"});
      });

      it("should type the parent column after the primary key", () => {
        const metadata = describeBucket(
          bucketId,
          bucket({
            primary: "sku",
            properties: {sku: {type: "bigint"}, tags: {type: "array", items: {type: "string"}}}
          })
        );

        expect(metadata.children[0].columns[0]).toMatchObject({name: "_parent", type: "bigint"});
      });

      it("should flatten the object items of an array into the child table", () => {
        const metadata = describeBucket(
          bucketId,
          bucket({
            properties: {
              id: {type: "uuid"},
              rows: {
                type: "array",
                items: {
                  type: "object",
                  required: ["sku"],
                  properties: {
                    sku: {type: "string"},
                    qty: {type: "number"},
                    box: {type: "object", properties: {w: {type: "number"}}}
                  }
                }
              }
            }
          })
        );

        const [rows] = metadata.children;
        expect(rows.columns.map(column => [column.name, column.notNull])).toEqual([
          ["_parent", true],
          ["_position", true],
          ["sku", true],
          ["qty", false],
          ["box__w", false]
        ]);
        expect(metadata.columnOf(["rows", "[]", "box", "w"])).toMatchObject({
          table: rows.name,
          name: "box__w"
        });
      });

      it("should give an array inside an object its own child table", () => {
        const metadata = describeBucket(
          bucketId,
          bucket({
            properties: {
              id: {type: "uuid"},
              contact: {
                type: "object",
                properties: {phones: {type: "array", items: {type: "string"}}}
              }
            }
          })
        );

        expect(metadata.children.map(table => table.name)).toEqual([
          `bucket_${bucketId}__contact__phones`
        ]);
      });

      it("should keep an array without items as a jsonb column", () => {
        const metadata = describeBucket(
          bucketId,
          bucket({properties: {id: {type: "uuid"}, loose: {type: "array"}}})
        );

        expect(metadata.children).toEqual([]);
        expect(metadata.columnOf(["loose"])).toMatchObject({type: "jsonb"});
      });

      it("should shorten the name of a child table that would be too long", () => {
        const long = "a".repeat(40);
        const metadata = describeBucket(
          bucketId,
          bucket({
            properties: {id: {type: "uuid"}, [long]: {type: "array", items: {type: "string"}}}
          })
        );

        expect(Buffer.byteLength(metadata.children[0].name)).toBe(63);
      });

      it("should index an array of scalars on its child table and refuse mixed tables", () => {
        const properties = {
          id: {type: "uuid"},
          title: {type: "string"},
          tags: {type: "array", items: {type: "string"}}
        };

        const metadata = describeBucket(
          bucketId,
          bucket({properties, indexes: [{definition: {tags: 1}, options: {}}]})
        );
        expect(metadata.children[0].indexes).toEqual([
          {
            table: metadata.children[0].name,
            name: `${metadata.children[0].name}__value_ix`,
            method: "btree",
            unique: false,
            columns: [{name: "_value", order: "asc"}]
          }
        ]);

        expect(() =>
          describeBucket(
            bucketId,
            bucket({properties, indexes: [{definition: {title: 1, tags: 1}, options: {}}]})
          )
        ).toThrow("spans more than one table");
      });
    });
  });

  describe("index conditions", () => {
    const properties = {
      id: {type: "uuid"},
      status: {type: "string"},
      attempts: {type: "number"},
      tags: {type: "array", items: {type: "string"}}
    };
    const withWhere = (where: string, definition: object = {status: 1}) =>
      describeBucket(
        bucketId,
        bucket({properties, indexes: [{definition, options: {unique: true, where}}]})
      );

    it("should carry the condition on the index", () => {
      const [index] = withWhere("document.attempts > 2 && document.status != null").main.indexes;

      expect(index.where).toEqual([
        {column: "attempts", operator: ">", value: 2},
        {column: "status", operator: "!=", value: null}
      ]);
    });

    it("should name an index by its condition so another condition is another index", () => {
      const first = withWhere('document.status == "a"').main.indexes[0].name;
      const second = withWhere('document.status == "b"').main.indexes[0].name;
      const plain = describeBucket(
        bucketId,
        bucket({properties, indexes: [{definition: {status: 1}, options: {unique: true}}]})
      ).main.indexes[0].name;

      expect(new Set([first, second, plain]).size).toBe(3);
      expect(plain).toMatch(/_status_uq$/);
      expect(first).toMatch(/_status_w[0-9a-f]{8}_uq$/);
    });

    it.each([
      ["a property without a column", 'document.nope == "a"', "has no column"],
      ["a property of another table", 'document.tags == "a"', "another table"],
      ["a value of the wrong type", "document.status == 3", "text column"],
      [
        "an unsupported expression",
        'document.status == "a" || document.status == "b"',
        "not a supported"
      ]
    ])("should reject %s", (_, where, message) => {
      expect(() => withWhere(where)).toThrow(message);
    });

    it("should reject a condition on a 2dsphere index", () => {
      expect(() =>
        describeBucket(
          bucketId,
          bucket({
            properties: {id: {type: "uuid"}, place: {type: "location"}, status: {type: "string"}},
            indexes: [{definition: {place: "2dsphere"}, options: {where: 'document.status == "a"'}}]
          })
        )
      ).toThrow("2dsphere");
    });
  });
});
