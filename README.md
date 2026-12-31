# Published rates

UK energy prices collected by [Tariff Beacon](https://github.com/mchittineni/tariff-beacon). A scheduled job writes this branch, so please do not edit it.

| File                    | Contents                                                                                     |
| ----------------------- | -------------------------------------------------------------------------------------------- |
| `tariffs/<source>.json` | Current and announced prices from one source, in the [tariff schema][schema]                 |
| `history/<source>/`     | Past prices, by product and by day. See [price history][history]                             |
| `status.json`           | When each source was last refreshed, whether it is stale, and which products are not updated |

- **Times:** a full refresh runs once a day. Next-day prices are collected in the evening.
- **`fetchedAt`** is when a record was first read with its current contents. To see how fresh a source is, use `lastSuccessAt` in `status.json`.
- **Check before you switch.** Prices can be wrong or out of date. The supplier's own quote is the one that counts.
- **Rights:** the MIT licence covers the project's code, not suppliers' prices. See [data sources][sources] for the terms of each source.

[history]: https://github.com/mchittineni/tariff-beacon/blob/main/packages/collectors/README.md#price-history
[schema]: https://github.com/mchittineni/tariff-beacon/tree/main/packages/schema
[sources]: https://github.com/mchittineni/tariff-beacon/blob/main/docs/data-sources.md
