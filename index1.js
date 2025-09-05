import axios from "axios";
import dotenv from "dotenv";

dotenv.config();

const SHOPIFY_STORE = process.env.SHOPIFY_STORE; // e.g. your-store.myshopify.com
const ACCESS_TOKEN = process.env.SHOPIFY_ADMIN_API_TOKEN;

const graphqlApi = axios.create({
  baseURL: `https://${SHOPIFY_STORE}/admin/api/2025-01/graphql.json`,
  headers: {
    "X-Shopify-Access-Token": ACCESS_TOKEN,
    "Content-Type": "application/json",
  },
});

async function fetchMenus() {
  const query = `
    query {
      menus(first: 50) {
        edges {
          node {
            id
            handle
            title
          }
        }
      }
    }
  `;

  try {
    const res = await graphqlApi.post("", { query });
    const menus = res.data?.data?.menus?.edges;

    if (!menus) {
      console.log("❌ No menus found");
      return;
    }

    console.log("✅ Menus:");
    menus.forEach((edge) => {
      const menu = edge.node;
      console.log(
        `GID: ${menu.id} | Handle: ${menu.handle} | Title: ${menu.title}`
      );
    });
  } catch (err) {
    console.error("❌ Error fetching menus:", err.message);
  }
}

// Run the function
fetchMenus();

// Get All Menu data and collection Gid and hadle.
