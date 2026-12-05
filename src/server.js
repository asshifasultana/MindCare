// Learning workspace: write your server entry point here.
import {app} from "./app.js";
const port= Number(process.env.PORT || 3000);

app.listen(port, function(){
    console.log("Server is running on port " + port);
});
