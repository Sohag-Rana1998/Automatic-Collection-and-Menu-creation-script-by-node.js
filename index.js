import axios from "axios";
import dotenv from "dotenv";

dotenv.config();

const SHOPIFY_STORE = process.env.SHOPIFY_STORE; // e.g., your-store.myshopify.com
const ACCESS_TOKEN = process.env.SHOPIFY_ADMIN_API_TOKEN;

const api = axios.create({
  baseURL: `https://${SHOPIFY_STORE}/admin/api/2025-01`,
  headers: {
    "X-Shopify-Access-Token": ACCESS_TOKEN,
    "Content-Type": "application/json",
  },
});

const graphqlApi = axios.create({
  baseURL: `https://${SHOPIFY_STORE}/admin/api/2025-01/graphql.json`,
  headers: {
    "X-Shopify-Access-Token": ACCESS_TOKEN,
    "Content-Type": "application/json",
  },
});

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Fetch all products and unique vendors
 */
async function fetchAllProducts() {
  let products = [];
  let url = `/products.json?limit=250`;

  while (url) {
    const res = await api.get(url);
    products = products.concat(res.data.products);

    const linkHeader = res.headers["link"];
    if (linkHeader && linkHeader.includes('rel="next"')) {
      const match = linkHeader.match(/<([^>]+)>; rel="next"/);
      url = match ? match[1].split("admin/api/2025-01")[1] : null;
      await delay(500);
    } else {
      url = null;
    }
  }
  return products;
}

/**
 * Create a smart collection for a vendor
 */
async function createCollection(vendor) {
  try {
    const res = await api.post("/smart_collections.json", {
      smart_collection: {
        title: vendor,
        rules: [
          {
            column: "vendor",
            relation: "equals",
            condition: vendor,
          },
        ],
        published: true,
      },
    });

    const collection = res.data.smart_collection;
    console.log(`✅ Created collection: ${collection.title}`);
    return {
      title: collection.title,
      admin_graphql_api_id: collection.admin_graphql_api_id,
    };
  } catch (err) {
    if (err.response && err.response.data.errors) {
      console.error(
        `❌ Error creating collection for ${vendor}:`,
        err.response.data.errors
      );
    } else {
      console.error(err.message);
    }
    return null;
  }
}

/**
 * Fetch existing menu items from a menu
 */
async function fetchMenuItems(menuId) {
  const query = `
    query {
      node(id: "${menuId}") {
        ... on Menu {
          id
          title
          items {
            id
            title
            type
            resourceId
          }
        }
      }
    }
  `;

  const res = await graphqlApi.post("", { query });
  const menu = res.data?.data?.node;
  if (!menu) {
    console.error(`❌ Menu with ID ${menuId} not found`);
    return null;
  }
  return menu.items || [];
}

/**
 * Update menu with new items (merge with existing)
 */
async function updateMenu(menuId, menuTitle, newItems) {
  // Fetch existing menu items
  const existingItems = await fetchMenuItems(menuId);
  if (!existingItems) return;

  // Merge without duplicates
  const mergedItems = [...existingItems];

  for (const item of newItems) {
    if (
      !existingItems.find((i) => i.resourceId === item.admin_graphql_api_id)
    ) {
      mergedItems.push({
        title: item.title,
        type: "COLLECTION",
        resourceId: item.admin_graphql_api_id,
      });
    }
  }

  // Build inline items string for GraphQL
  const itemsString = mergedItems
    .map(
      (i) =>
        `{title: "${i.title}", type: COLLECTION, resourceId: "${i.resourceId}"}`
    )
    .join(",");

  const mutation = `
    mutation {
      menuUpdate(
        id: "${menuId}",
        title: "${menuTitle}",
        items: [${itemsString}]
      ) {
        menu {
          id
          handle
          title
          items {
            id
            title
            type
            resourceId
          }
        }
        userErrors {
          field
          message
        }
      }
    }
  `;

  const res = await graphqlApi.post("", { query: mutation });

  if (res.data.errors) {
    console.error("❌ GraphQL errors:", res.data.errors);
    return;
  }

  const menuUpdate = res.data.data?.menuUpdate;
  if (!menuUpdate) {
    console.error("❌ menuUpdate missing in response");
    return;
  }

  if (menuUpdate.userErrors.length > 0) {
    console.error("❌ Menu update errors:", menuUpdate.userErrors);
  } else {
    console.log(
      `✅ Menu updated successfully with ${newItems.length} new items`
    );
  }
}

/**
 * Main execution
 */
(async () => {
  console.log("Fetching products...");
  const products = await fetchAllProducts();
  const vendors = [...new Set(products.map((p) => p.vendor).filter(Boolean))];

  console.log(`Found ${vendors.length} unique vendors`);

  const menuId = "gid://shopify/Menu/244926742772"; // Your menu GID
  const menuTitle = "Shop By Brand";

  const collections = [];

  for (const vendor of vendors) {
    const collection = await createCollection(vendor);
    if (collection) collections.push(collection);
    await delay(500);
  }

  if (collections.length > 0) {
    await updateMenu(menuId, menuTitle, collections);
  }

  console.log("🎉 Done creating collections and updating menu!");
})();

// Set up correct gid and handle for menu
